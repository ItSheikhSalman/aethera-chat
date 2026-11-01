param([switch] $DiagnosePreviousFailure, [switch] $PreserveEmptyPending, [switch] $ProbeOnly)
$previousErrors = @($global:Error)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$evidence = Join-Path $root 'artifacts'
. (Join-Path $PSScriptRoot 'supabase-file-safety.ps1')
$destination = Join-Path $root '.env.supabase-test.local'
$pending = $destination + '.pending-' + [guid]::NewGuid().ToString('N')
$createdPending = $false
$runtimeSecure = $null
$migratorSecure = $null
$utf8 = New-Object System.Text.UTF8Encoding($false)
$stage = 'preflight'

function Write-SetupDiagnostic($Record, [string] $Step) {
    # Compare only fixed messages emitted by this script. Never serialize an
    # exception message, command line, target, stack text, URL or credential.
    $known = @{
        'Empty password.' = 'EMPTY_ROLE_PASSWORD'
        'Role passwords must be distinct.' = 'ROLE_PASSWORDS_IDENTICAL'
        'Existing environment must be preserved.' = 'EXISTING_ENVIRONMENT_PRESERVED'
        'Existing pending environment must be preserved.' = 'PENDING_ENVIRONMENT_PRESERVED'
        'Pending recovery requires a protected empty regular file.' = 'UNSAFE_PENDING_PRESERVED'
        'Protected credential file required.' = 'WINDOWS_ACL_VERIFICATION'
        'Environment file is not ignored.' = 'IGNORE_RULE'
        'Invalid saved staging connection metadata.' = 'ENDPOINT_METADATA'
        'The verified pooler CA file is missing.' = 'CA_FILE_MISSING'
        'Separate role verification is required first.' = 'ROLE_PROOF'
        'Inherited file access was not removed.' = 'WINDOWS_ACL_VERIFICATION'
        'Unexpected file access.' = 'WINDOWS_ACL_VERIFICATION'
        'Unsupported CA path.' = 'CA_PATH_FORMAT'
        'Provider probe timed out.' = 'PROVIDER_PROBE_TIMEOUT'
        'Unexpected provider state. Keep schema initialization blocked.' = 'PROVIDER_STATE'
    }
    $category = $Step
    if ($Record -and $known.ContainsKey($Record.Exception.Message)) { $category = $known[$Record.Exception.Message] }
    $lineNumbers = @()
    if ($Record) {
        $lineNumbers = @([regex]::Matches([string]$Record.ScriptStackTrace, 'supabase-staging-configure\.ps1:\s*line\s+(\d+)') | ForEach-Object { [int]$_.Groups[1].Value })
    }
    $report = [ordered]@{
        timestamp = [DateTime]::UtcNow.ToString('o'); category = $category; step = $Step
        exceptionType = if ($Record) { $Record.Exception.GetType().FullName } else { $null }
        innerExceptionType = if ($Record -and $Record.Exception.InnerException) { $Record.Exception.InnerException.GetType().FullName } else { $null }
        hresult = if ($Record) { $Record.Exception.HResult } else { $null }
        scriptLineNumbers = $lineNumbers
        environmentFileExists = [bool](Test-Path -LiteralPath $destination)
        pendingFiles = @(Get-ChildItem -LiteralPath $root -Force -File | Where-Object { $_.Name.StartsWith('.env.supabase-test.local.pending-') } | ForEach-Object { [pscustomobject]@{ name=$_.Name; bytes=$_.Length } })
        credentialsIncluded = $false
    }
    $diagnosticPath = Join-Path $evidence ('supabase-config-failure-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff') + '.json')
    [IO.File]::WriteAllText($diagnosticPath, ($report | ConvertTo-Json -Depth 4), $utf8)
    Write-Host ('Sanitized category: ' + $category)
    Write-Host 'Diagnostic saved locally without exception text or credentials. Existing environment and pending files are preserved.'
}

if ($DiagnosePreviousFailure) {
    $saved = $previousErrors | Where-Object { ([string]$_.ScriptStackTrace).Contains('supabase-staging-configure.ps1') } | Select-Object -First 1
    if ($saved) { Write-SetupDiagnostic $saved 'PREVIOUS_LOCAL_SETUP_FAILURE' }
    else { Write-SetupDiagnostic $null 'PREVIOUS_EXCEPTION_NOT_IN_THIS_TERMINAL' }
    return
}

function Read-PlainSecret([Security.SecureString] $Secret) {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secret)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function New-TestSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $rng.GetBytes($bytes)
        return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    } finally { $rng.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
}

try {
    $stage = 'PREFLIGHT'
    Assert-StagingFileState $destination -PreserveEmptyPending:$PreserveEmptyPending -ProbeOnly:$ProbeOnly
    & git -C $root check-ignore --quiet --no-index -- .env.supabase-test.local
    if ($LASTEXITCODE -ne 0) { throw 'Environment file is not ignored.' }
    $connection = Get-Content -LiteralPath (Join-Path $evidence 'supabase-staging-connection.json') -Raw | ConvertFrom-Json
    if ($connection.hostname -notmatch '^[a-z0-9-]+\.pooler\.supabase\.com$' -or $connection.projectRef -notmatch '^[a-z0-9]{8,64}$') { throw 'Invalid saved staging connection metadata.' }
    if (-not (Test-Path -LiteralPath $connection.caFile -PathType Leaf)) { throw 'The verified pooler CA file is missing.' }
    foreach ($role in @('muvlk_runtime', 'muvlk_migrator')) {
        $proof = Get-Content -LiteralPath (Join-Path $evidence ('supabase-staging-' + $role + '-check.json')) -Raw | ConvertFrom-Json
        $expectedPort = if ($role -eq 'muvlk_runtime') { 6543 } else { 5432 }
        if ($proof.role -ne $role -or $proof.port -ne $expectedPort -or -not $proof.identityPassed -or -not $proof.privilegeGatePassed -or $proof.tlsMode -ne 'verify-full' -or $proof.checks.application_schema_present) { throw 'Separate role verification is required first.' }
    }

    if (-not $ProbeOnly) {
    Write-Host 'Configure the verified STAGING project only. No database initialization is performed.'
    Write-Host 'Enter the two existing role passwords. Do not enter the administrator password.'
    $stage = 'PASSWORD_PROMPTS'
    $runtimeSecure = Read-Host 'Existing muvlk_runtime password' -AsSecureString
    $migratorSecure = Read-Host 'Existing muvlk_migrator password' -AsSecureString
    if ($runtimeSecure.Length -eq 0 -or $migratorSecure.Length -eq 0) { throw 'Empty password.' }

    # Compare complete values before creating a candidate. Existing files stay untouched.
    $stage = 'SECURE_STRING_CONVERSION'
    $runtimePassword = Read-PlainSecret $runtimeSecure
    $migratorPassword = Read-PlainSecret $migratorSecure
    if ([string]::Equals($runtimePassword, $migratorPassword, [StringComparison]::Ordinal)) { throw 'Role passwords must be distinct.' }
    Write-Host 'Separate role password inputs confirmed. Values are not displayed.'

    # Create an empty file, remove inherited access, then verify ACLs BEFORE
    # writing any secret. Only the current Windows user and SYSTEM.
    $stage = 'EMPTY_FILE_CREATION'
    $empty = [IO.File]::Open($pending, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $createdPending = $true
    $empty.Dispose()
    $stage = 'WINDOWS_ACL_CONSTRUCTION'
    $userSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $systemSid = New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
    $acl = New-Object Security.AccessControl.FileSecurity
    $acl.SetOwner($userSid)
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in @($userSid, $systemSid)) {
        $rule = New-Object Security.AccessControl.FileSystemAccessRule($sid, [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow)
        $acl.AddAccessRule($rule)
    }
    $stage = 'WINDOWS_ACL_APPLICATION'
    Set-Acl -LiteralPath $pending -AclObject $acl
    $stage = 'WINDOWS_ACL_VERIFICATION'
    Assert-ProtectedStagingFile $pending
    $stage = 'PASSWORD_URL_ENCODING'
    $runtimeUrl = 'postgresql://muvlk_runtime.' + $connection.projectRef + ':' + [Uri]::EscapeDataString($runtimePassword) + '@' + $connection.hostname + ':6543/postgres'
    $migratorUrl = 'postgresql://muvlk_migrator.' + $connection.projectRef + ':' + [Uri]::EscapeDataString($migratorPassword) + '@' + $connection.hostname + ':5432/postgres'
    $stage = 'CA_PATH_FORMAT'
    $caPath = ([string]$connection.caFile).Replace('\', '/')
    if ($caPath.Contains('"') -or $caPath.Contains("`n") -or $caPath.Contains("`r")) { throw 'Unsupported CA path.' }
    $stage = 'TEST_KEY_GENERATION'
    $lines = @(
        '# Local synthetic staging only. Never use these fresh test keys with historical data.'
        'MUVLK_STATE_BACKEND=postgres'
        'MUVLK_STATE_DATABASE_MODE=transaction'
        'MUVLK_STATE_POOL_MAX=1'
        ('MUVLK_STATE_DATABASE_URL="' + $runtimeUrl + '"')
        ('MUVLK_STATE_DATABASE_CA_FILE="' + $caPath + '"')
        'MUVLK_STATE_MIGRATION_DATABASE_MODE=session'
        ('MUVLK_STATE_MIGRATION_DATABASE_URL="' + $migratorUrl + '"')
        ('MUVLK_STATE_MIGRATION_DATABASE_CA_FILE="' + $caPath + '"')
        ('MUVLK_STORAGE_SECRET=' + (New-TestSecret))
        ('SESSION_SECRET=' + (New-TestSecret))
    )
    $stage = 'ENVIRONMENT_FILE_WRITE'
    $bytes = $utf8.GetBytes(($lines -join "`n") + "`n")
    $stream = [IO.File]::Open($pending, [IO.FileMode]::Open, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try { $stream.Write($bytes, 0, $bytes.Length); $stream.Flush($true) }
    finally { $stream.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
    # File.Move refuses an existing destination; never overwrite previous keys.
    $stage = 'ENVIRONMENT_FILE_RENAME'
    [IO.File]::Move($pending, $destination)
    $createdPending = $false
    Assert-ProtectedStagingFile $destination
    $runtimePassword = $null; $migratorPassword = $null; $runtimeUrl = $null; $migratorUrl = $null; $lines = $null
    Write-Host 'Protected ignored environment file created. Credentials were not displayed.'
    }
    Write-Host 'Running the existing read-only provider probe; no application data or schema writes...'

    $stage = 'PROVIDER_PROBE_SETUP'
    $node = (Get-Command node.exe -CommandType Application).Source
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = $node
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $probe = Join-Path $root 'scripts/state/probe-supabase.mjs'
    $start.Arguments = '"--env-file=' + $destination + '" "' + $probe + '" --authorized-disposable-project ' + $connection.projectRef + ' --runtime-role muvlk_runtime --migration-role muvlk_migrator'
    # Parent shell settings must never override the isolated staging env file.
    foreach ($key in @($start.EnvironmentVariables.Keys)) {
        if ($key -like 'MUVLK_STATE_*' -or $key -like 'PG*' -or $key -in @('MUVLK_STORAGE_SECRET','SESSION_SECRET','NODE_OPTIONS','NODE_TLS_REJECT_UNAUTHORIZED','NODE_EXTRA_CA_CERTS','SSL_CERT_FILE','SSL_CERT_DIR')) { $start.EnvironmentVariables.Remove($key) }
    }
    $process = New-Object Diagnostics.Process
    $process.StartInfo = $start
    $stage = 'PROVIDER_PROBE_START'
    [void]$process.Start()
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    if (-not $process.WaitForExit(90000)) { $process.Kill(); throw 'Provider probe timed out.' }
    $output = $stdoutTask.Result
    $probeExit = $process.ExitCode
    $process.Dispose()
    if ($probeExit -ne 0) {
        Write-SetupDiagnostic $null 'PROVIDER_PROBE_FAILED'
        try {
            $failure = $output | ConvertFrom-Json
            $allowed = @('PASSWORD_AUTHENTICATION_FAILED','LOGIN_REJECTED','PRIVILEGE_DENIED','CONNECTION_LIMIT','ENDPOINT_DNS','CONNECTION_UNAVAILABLE','CONNECTION_LOST','CONNECTION_TIMEOUT','TLS_HOSTNAME','TLS_CERTIFICATE','CONFIGURATION_OR_PRIVILEGE_GATE','PROVIDER_VALIDATION_FAILED')
            if ($failure.passed -eq $false -and $failure.category -cin $allowed) { Write-Host ('Sanitized provider category: ' + $failure.category) }
        } catch { }
        Write-Host 'Provider probe failed. The protected environment is preserved; no schema was initialized. Report probe failed without sharing file contents.'
        return
    }
    $stage = 'PROVIDER_PROBE_RESULT'
    $result = $output | ConvertFrom-Json
    if (-not $result.passed -or -not $result.readOnly -or $result.runtime.schemaPresent -or $result.migration.schemaPresent) { throw 'Unexpected provider state. Keep schema initialization blocked.' }
    # The existing probe emits only sanitized booleans/status, never credentials.
    $result | Add-Member -NotePropertyName checkedAt -NotePropertyValue ([DateTime]::UtcNow.ToString('o'))
    [IO.File]::WriteAllText((Join-Path $evidence ('supabase-staging-provider-probe-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfff') + '.json')), ($result | ConvertTo-Json -Depth 5), $utf8)
    Write-Host 'PASS: runtime and migrator provider connections verified. Application schema remains absent.'
    Write-Host 'Stop here and reply: configuration and probe finished. Schema changes still require separate approval.'
} catch {
    Write-SetupDiagnostic $_ $stage
    Write-Host 'Setup stopped safely. Do not initialize schema, re-enter credentials or rerun setup until the diagnostic has been reviewed.'
} finally {
    if ($runtimeSecure) { $runtimeSecure.Dispose() }
    if ($migratorSecure) { $migratorSecure.Dispose() }
    $runtimePassword = $null; $migratorPassword = $null; $runtimeUrl = $null; $migratorUrl = $null; $lines = $null
    if ($createdPending -and (Test-Path -LiteralPath $pending)) { Write-Host 'The partial local file was preserved. Its contents are not displayed.' }
}
