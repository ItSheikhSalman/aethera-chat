param(
  [Parameter(Mandatory=$true)][ValidateSet('protect-new','check')][string]$Action,
  [Parameter(Mandatory=$true)][string]$Directory
)
$ErrorActionPreference = 'Stop'
try {
  $root = Get-Item -LiteralPath $Directory -Force
  if (-not $root.PSIsContainer -or ($root.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Invalid directory' }
  $owner = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
  if ($Action -eq 'protect-new') {
    if (@(Get-ChildItem -LiteralPath $root.FullName -Force).Count) { throw 'Only empty new directories may be protected' }
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetOwner($owner)
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in @($owner,$system)) {
      $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')
      $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $root.FullName -AclObject $acl
  }
  $pending = [Collections.Generic.Queue[IO.FileSystemInfo]]::new()
  $pending.Enqueue([IO.DirectoryInfo]::new($root.FullName))
  $count = 0
  $discovered = 1
  while ($pending.Count) {
    if (++$count -gt 20000) { throw 'Tree exceeds bound' }
    $item = $pending.Dequeue()
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked state refused' }
    $acl = $item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access -bor [Security.AccessControl.AccessControlSections]::Owner)
    if ($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $owner.Value) { throw 'Owner mismatch' }
    $ownerAllowed = $false
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
      $sid = $rule.IdentityReference.Value
      if ($sid -notin @($owner.Value,$system.Value) -or $rule.AccessControlType -ne 'Allow') { throw 'Broad state permissions refused' }
      if ($sid -eq $owner.Value) { $ownerAllowed = $true }
    }
    if (-not $ownerAllowed) { throw 'Owner grant missing' }
    if ($item -is [IO.DirectoryInfo]) {
      foreach ($child in $item.EnumerateFileSystemInfos()) {
        if (++$discovered -gt 20000) { throw 'Tree exceeds bound' }
        $pending.Enqueue($child)
      }
    }
  }
} catch { [Console]::Error.WriteLine('Protected state permission validation failed.'); exit 1 }
