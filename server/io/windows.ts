import { execFile } from "node:child_process";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { WINDOWS_DEVICE_NAME } from "../../shared/limits";

// What a Windows daemon needs in place of POSIX owners and modes. Node reports uid 0 and mode 0666 for everything there
// and its chmod only sets the read-only bit, so a private directory is made with an access list instead.

export const onWindows = process.platform === "win32";

/** Whether a valid key is reserved for a device on this daemon. */
export function isDeviceName(key: string, windows = onWindows): boolean {
  return windows && WINDOWS_DEVICE_NAME.test(key);
}

const run = promisify(execFile);

// Windows PowerShell 5.1 provides the .NET Framework directory ACL API. Build the
// protected DACL in memory and apply it in one operation. Never reset an existing
// directory to its parent's permissions, even while migrating from an older ACL.
// The directory arrives as data. No path or value is interpolated into the script.
const PRIVATE_DIRECTORY = `
$ErrorActionPreference = 'Stop'
$path = $env:SI_DIRECTORY
$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$inherit = [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
$full = [System.Security.AccessControl.FileSystemRights]::FullControl
function Test-PrivateDirectory {
  if ([System.IO.File]::GetAttributes($path) -band [System.IO.FileAttributes]::ReparsePoint) { throw 'link' }
  $acl = [System.IO.Directory]::GetAccessControl($path)
  $type = [System.Security.Principal.SecurityIdentifier]
  $rules = $acl.GetAccessRules($true, $true, $type)
  return ($acl.AreAccessRulesProtected -and $acl.GetOwner($type).Equals($sid) -and
    $rules.Count -eq 1 -and $rules[0].IdentityReference.Equals($sid) -and
    $rules[0].AccessControlType -eq 'Allow' -and !$rules[0].IsInherited -and
    $rules[0].FileSystemRights -eq $full -and $rules[0].InheritanceFlags -eq $inherit -and
    $rules[0].PropagationFlags -eq 'None')
}
if (!(Test-PrivateDirectory)) {
  $privateAcl = [System.Security.AccessControl.DirectorySecurity]::new()
  $privateAcl.SetOwner($sid)
  $privateAcl.SetAccessRuleProtection($true, $false)
  $privateAcl.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid, $full, $inherit, 'None', 'Allow'))
  [System.IO.Directory]::SetAccessControl($path, $privateAcl)
  if (!(Test-PrivateDirectory)) { throw 'unexpected permissions' }
}
'private'
`;

/** ACLs can change without a new inode. Check each hold, including the one before each write. */
export async function makePrivate(directory: string): Promise<void> {
  const before = await lstat(directory, { bigint: true });
  if (!before.isDirectory()) throw new Error("not a directory");
  const root = process.env.SystemRoot ?? "C:\\Windows";
  const program = join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const { stdout } = await run(program, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", PRIVATE_DIRECTORY], {
    env: { SystemRoot: root, WINDIR: root, SI_DIRECTORY: directory },
    timeout: 5_000,
    windowsHide: true,
  });
  const after = await lstat(directory, { bigint: true });
  if (stdout.trim() !== "private" || !after.isDirectory() || before.dev !== after.dev || before.ino !== after.ino) {
    throw new Error("unverified directory");
  }
}
