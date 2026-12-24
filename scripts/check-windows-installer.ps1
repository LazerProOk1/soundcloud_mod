# Walk through the Windows installer like a person: every page is photographed, the app is installed,
# updated over itself, and removed again. Usage: check-windows-installer.ps1 <setup.exe> <folder for pictures>
param([string]$Setup, [string]$Out)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Win {
  public struct Rect { public int L, T, R, B; }
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32")] static extern bool EnumWindows(Each f, IntPtr p);
  [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr h, IntPtr after, string type, string text);
  [DllImport("user32")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32")] public static extern bool SetProcessDPIAware();
  [DllImport("user32")] public static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
  [DllImport("dwmapi")] public static extern int DwmGetWindowAttribute(IntPtr h, int a, out Rect r, int n);
  public static string Class(IntPtr h) { var s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
  public static string Text(IntPtr h) { var s = new StringBuilder(256); GetWindowText(h, s, 256); return s.ToString(); }
  public static IntPtr[] Dialogs() {
    var all = new List<IntPtr>();
    EnumWindows((h, p) => { if (IsWindowVisible(h) && Class(h) == "#32770") all.Add(h); return true; }, IntPtr.Zero);
    return all.ToArray();
  }
}
'@
[Win]::SetProcessDPIAware() | Out-Null

function Wait-For([scriptblock]$Ready, [string]$What) {
  for ($i = 0; $i -lt 300; $i++) { $r = & $Ready; if ($r) { return $r }; Start-Sleep -Milliseconds 100 }
  throw "Waited 30 s for: $What"
}
function Get-Dialog { Wait-For { [Win]::Dialogs() | Where-Object { [Win]::Text($_) -match 'SoundCloud Mod|Installer Language' } | Select-Object -First 1 } 'a window of the installer' }
function Save-Picture([IntPtr]$Window, [string]$Name) {
  [Win]::SetForegroundWindow($Window) | Out-Null
  Start-Sleep -Milliseconds 500
  $r = New-Object Win+Rect
  [Win]::DwmGetWindowAttribute($Window, 9, [ref]$r, 16) | Out-Null
  # Windows leaves rubbish in the transparency of a picture that has one.
  $bmp = New-Object Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T), ([Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
  $bmp.Save((Join-Path $Out "$Name.png"))
  Write-Host "$Name $($bmp.Width)x$($bmp.Height)"
}
function Push-Button([IntPtr]$Window, [int]$Id) {
  $button = Wait-For { $b = [Win]::GetDlgItem($Window, $Id); if ([Win]::IsWindowEnabled($b)) { $b } } "button $Id"
  [Win]::PostMessage($button, 0xF5, 0, 0) | Out-Null
  Start-Sleep -Milliseconds 700
}
function Assert($Condition, [string]$What) { if (-not $Condition) { throw "Failed: $What" }; Write-Host "ok   $What" }

$exe = "$env:LOCALAPPDATA\SoundCloud Mod\soundcloud-desktop.exe"
$language = 'HKCU:\Software\LazerProOk1\SoundCloud Mod'

# English: the choice of the language and the first page.
$p = Start-Process $Setup -PassThru
$w = Get-Dialog; Save-Picture $w '0-language'; Push-Button $w 1
$w = Get-Dialog; Save-Picture $w '1-welcome-en'; Push-Button $w 2
$p.WaitForExit(20000) | Out-Null
Assert $p.HasExited 'cancel closes the installer'

# Russian, to the end.
New-Item -Force $language | Out-Null
Set-ItemProperty $language 'Installer Language' '1049'
$p = Start-Process $Setup -PassThru
$w = Get-Dialog; Save-Picture $w '1-welcome'; Push-Button $w 1
Save-Picture $w '2-folder'
$install = [Win]::GetDlgItem($w, 1)
[Win]::PostMessage($install, 0xF5, 0, 0) | Out-Null
Start-Sleep -Milliseconds 250
Save-Picture $w '3-installing'
Wait-For { [Win]::IsWindowEnabled([Win]::GetDlgItem($w, 1)) } 'the end of the installation' | Out-Null
Save-Picture $w '4-installed'; Push-Button $w 1
Save-Picture $w '5-done'
# A click on the words of the first checkbox must reach the checkbox under them.
$page = 0
do { $page = [Win]::FindWindowEx($w, $page, '#32770', $null) } until ($page -eq 0 -or [Win]::IsWindowVisible($page))
$box = [Win]::FindWindowEx($page, 0, 'Button', $null)
for ($c = [Win]::FindWindowEx($page, 0, $null, $null); $c -ne 0; $c = [Win]::FindWindowEx($page, $c, $null, $null)) {
  $q = New-Object Win+Rect; [Win]::GetWindowRect($c, [ref]$q) | Out-Null
  Write-Host "$([Win]::Class($c)) [$([Win]::Text($c))] $($q.L),$($q.T) $($q.R - $q.L)x$($q.B - $q.T)"
}
$before = [Win]::SendMessage($box, 0xF0, 0, 0)
$at = New-Object Win+Rect
[Win]::GetWindowRect($box, [ref]$at) | Out-Null
[Win]::SetCursorPos($at.L + 60, [int](($at.T + $at.B) / 2)) | Out-Null
[Win]::mouse_event(2, 0, 0, 0, 0); [Win]::mouse_event(4, 0, 0, 0, 0)
Start-Sleep -Milliseconds 400
Assert ([Win]::SendMessage($box, 0xF0, 0, 0) -ne $before) 'a click on the words changes the checkbox'
Save-Picture $w '6-done-unchecked'; Push-Button $w 1
$p.WaitForExit(20000) | Out-Null
Assert (Test-Path $exe) 'the app is installed'

# The updater of the app installs without a question.
$p = Start-Process $Setup '/P', '/UPDATE' -PassThru
Assert ($p.WaitForExit(90000) -and $p.ExitCode -eq 0) 'the update installs by itself'

# A second start offers to reinstall.
$p = Start-Process $Setup -PassThru
$w = Get-Dialog; Push-Button $w 1; Save-Picture $w '7-already-installed'; Push-Button $w 2
$p.WaitForExit(20000) | Out-Null

$p = Start-Process "$env:LOCALAPPDATA\SoundCloud Mod\uninstall.exe" -PassThru
$w = Get-Dialog; Save-Picture $w '8-remove'; Push-Button $w 1
Wait-For { [Win]::IsWindowEnabled([Win]::GetDlgItem($w, 1)) } 'the end of the removal' | Out-Null
Save-Picture $w '9-removed'; Push-Button $w 1
Wait-For { -not (Test-Path $exe) } 'the removal of the app' | Out-Null
Assert (-not (Test-Path $exe)) 'the app is removed'
