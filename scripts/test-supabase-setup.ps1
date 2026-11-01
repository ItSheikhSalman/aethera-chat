$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $PSScriptRoot 'state/supabase-staging-configure.ps1'
. (Join-Path $PSScriptRoot 'state/supabase-file-safety.ps1')
$tokens = $null; $errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($source, [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw 'Configuration syntax failure.' }
$definition = $ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-PlainSecret'}, $false)
. ([scriptblock]::Create($definition.Extent.Text))
$text = [IO.File]::ReadAllText($source)
$start = $text.IndexOf("    `$stage = 'SECURE_STRING_CONVERSION'")
$end = $text.IndexOf('    # Create an empty file')
if ($start -lt 0 -or $end -le $start -or $text.IndexOf('[IO.File]::Open($pending') -lt $end) { throw 'Comparison must precede candidate creation.' }
$guard = [scriptblock]::Create($text.Substring($start, $end - $start))
$pairs = @(
    @('SYNTHETIC-equal!', 'SYNTHETIC-equal!'),
    @('SYNTHETIC-Left!', 'SYNTHETIC-Rght!'),
    @('SYNTHETIC-short', 'SYNTHETIC-longer'),
    @('SYNTHETIC-prefix-A', 'SYNTHETIC-prefix-B'),
    @('SYNTHETIC-Capital', 'SYNTHETIC-capital'),
    @('SYNTHETIC-space', 'SYNTHETIC-space '),
    @('SYNTHETIC-#%&?+$!A', 'SYNTHETIC-#%&?+$!B'),
    @(('SYNTHETIC-' + [char]0xE9), ('SYNTHETIC-' + [char]0xE8)),
    @("SYNTHETIC-`0A", "SYNTHETIC-`0B"),
    @((('SYNTHETIC-' * 200) + 'A'), (('SYNTHETIC-' * 200) + 'B'))
)
foreach ($pair in $pairs) {
    $runtimeSecure = New-Object Security.SecureString
    $migratorSecure = New-Object Security.SecureString
    foreach ($c in $pair[0].ToCharArray()) { $runtimeSecure.AppendChar($c) }
    foreach ($c in $pair[1].ToCharArray()) { $migratorSecure.AppendChar($c) }
    try {
        $rejected = $false
        try { . $guard 6>$null } catch {
            if ($_.Exception.Message -cne 'Role passwords must be distinct.') { throw 'Unexpected comparison failure.' }
            $rejected = $true
        }
        if ($rejected -ne [string]::Equals($pair[0], $pair[1], [StringComparison]::Ordinal) -or
            $runtimePassword -cne $pair[0] -or $migratorPassword -cne $pair[1]) { throw 'Full value comparison failed.' }
        if ([Uri]::UnescapeDataString([Uri]::EscapeDataString($runtimePassword)) -cne $pair[0]) { throw 'URL encoding round trip failed.' }
    } finally { $runtimeSecure.Dispose(); $migratorSecure.Dispose(); $runtimePassword=$null; $migratorPassword=$null }
}

$folder = Join-Path $root ('artifacts/supabase-setup-test-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($folder)
$destination = Join-Path $folder '.env.supabase-test.local'
$pending = $destination + '.pending-synthetic'
[IO.File]::WriteAllText($pending, '')
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = New-Object Security.AccessControl.FileSecurity
$acl.SetOwner($sid); $acl.SetAccessRuleProtection($true, $false)
foreach ($identity in @($sid, (New-Object Security.Principal.SecurityIdentifier('S-1-5-18')))) {
    $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')))
}
Set-Acl -LiteralPath $pending -AclObject $acl
function Expect-Refusal([scriptblock] $Action, [string] $Expected) {
    try { & $Action } catch {
        if ($_.Exception.Message -cne $Expected) { throw 'Wrong refusal category.' }
        return
    }
    throw 'Expected refusal was missing.'
}
$before = (Get-Acl -LiteralPath $pending).Sddl
Expect-Refusal { Assert-StagingFileState $destination } 'Existing pending environment must be preserved.'
Assert-StagingFileState $destination -PreserveEmptyPending
if ((Get-Item -LiteralPath $pending).Length -ne 0 -or (Get-Acl -LiteralPath $pending).Sddl -cne $before) { throw 'Empty file changed.' }
[IO.File]::WriteAllText($pending, 'SYNTHETIC-PRESERVE')
Expect-Refusal { Assert-StagingFileState $destination -PreserveEmptyPending } 'Pending recovery requires a protected empty regular file.'
if ([IO.File]::ReadAllText($pending) -cne 'SYNTHETIC-PRESERVE') { throw 'Nonempty file changed.' }
[IO.File]::WriteAllText($destination, 'SYNTHETIC-EXISTING')
Expect-Refusal { Assert-StagingFileState $destination -PreserveEmptyPending } 'Existing environment must be preserved.'
Expect-Refusal { Assert-StagingFileState $destination -ProbeOnly } 'Protected credential file required.'
Set-Acl -LiteralPath $destination -AclObject $acl
Assert-StagingFileState $destination -ProbeOnly
if ([IO.File]::ReadAllText($destination) -cne 'SYNTHETIC-EXISTING') { throw 'Existing file changed.' }
# An unexpected ACL cannot be bypassed by the recovery switch.
$unprotected = Join-Path $folder 'unsafe'
[void][IO.Directory]::CreateDirectory($unprotected)
$unsafeDestination = Join-Path $unprotected '.env.supabase-test.local'
[IO.File]::WriteAllText(($unsafeDestination + '.pending-unsafe'), '')
Expect-Refusal { Assert-StagingFileState $unsafeDestination -PreserveEmptyPending } 'Protected credential file required.'
$directoryDestination = Join-Path $folder 'directory-env'
[void][IO.Directory]::CreateDirectory(($directoryDestination + '.pending-directory'))
Expect-Refusal { Assert-StagingFileState $directoryDestination -PreserveEmptyPending } 'Pending recovery requires a protected empty regular file.'
# The diagnostics must omit even secret-looking exception text.
$diagnostic = $ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Write-SetupDiagnostic'}, $false)
. ([scriptblock]::Create($diagnostic.Extent.Text))
$evidence=$folder; $root=$folder; $utf8=New-Object Text.UTF8Encoding($false)
try { throw 'SYNTHETIC_EXCEPTION_SECRET_CANARY' } catch { Write-SetupDiagnostic $_ 'SYNTHETIC_FAILURE' 6>$null }
foreach ($file in Get-ChildItem -LiteralPath $folder -Filter 'supabase-config-failure-*.json') {
    if ([IO.File]::ReadAllText($file.FullName).Contains('SYNTHETIC_EXCEPTION_SECRET_CANARY')) { throw 'Exception leaked.' }
}
$result = @{passed=$true; syntheticOnly=$true; comparisonCases=10; preservationAclAndRedactionChecks=9; actualCredentialsRead=$false; powershell=$PSVersionTable.PSVersion.ToString()}
$result | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $folder 'result.json')
$result | ConvertTo-Json
