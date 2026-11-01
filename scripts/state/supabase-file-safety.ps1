# Metadata/ACL checks only. Never reads credential file contents or mutates files.
function Assert-ProtectedStagingFile([string] $Path) {
    $file = Get-Item -LiteralPath $Path -Force
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Protected credential file required.' }
    $acl = Get-Acl -LiteralPath $Path
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    if (-not $acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $user) { throw 'Protected credential file required.' }
    $rules = @($acl.Access)
    if ($rules.Count -ne 2) { throw 'Protected credential file required.' }
    $seen = @()
    foreach ($rule in $rules) {
        $sid = $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
        if ($sid -notin @($user, 'S-1-5-18') -or $sid -in $seen -or $rule.IsInherited -or
            $rule.AccessControlType -ne [Security.AccessControl.AccessControlType]::Allow -or
            $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl) { throw 'Protected credential file required.' }
        $seen += $sid
    }
}

function Assert-StagingFileState([string] $Destination, [switch] $PreserveEmptyPending, [switch] $ProbeOnly) {
    if ($ProbeOnly) { Assert-ProtectedStagingFile $Destination; return }
    if (Test-Path -LiteralPath $Destination) { throw 'Existing environment must be preserved.' }
    $parent = Split-Path -Parent $Destination
    $prefix = (Split-Path -Leaf $Destination) + '.pending-'
    foreach ($file in @(Get-ChildItem -LiteralPath $parent -Force | Where-Object { $_.Name.StartsWith($prefix) })) {
        if (-not $PreserveEmptyPending) { throw 'Existing pending environment must be preserved.' }
        if ($file.PSIsContainer -or $file.Length -ne 0 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Pending recovery requires a protected empty regular file.' }
        Assert-ProtectedStagingFile $file.FullName
    }
}
