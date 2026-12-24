# The way a listener on Windows gets a new version: the last release stands on the computer, and its
# updater runs the new setup over it. Usage: check-windows-upgrade.ps1 <released setup> <new setup> <new version>
param([string]$Released, [string]$Setup, [string]$Version)
$ErrorActionPreference = 'Stop'

$folder = "$env:LOCALAPPDATA\SoundCloud Mod"
$exe = "$folder\soundcloud-desktop.exe"
$data = "$env:APPDATA\com.lazerprook1.soundcloudmod"

function Assert($Condition, [string]$What) { if (-not $Condition) { throw "Failed: $What" }; Write-Host "ok   $What" }
function Install([string]$File, [string[]]$With, [string]$What) {
  $p = Start-Process $File $With -PassThru
  Assert ($p.WaitForExit(120000) -and $p.ExitCode -eq 0) $What
}
function Get-Entry {
  @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -like 'SoundCloud Mod*')
}
function Get-Shortcut {
  @(Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu", ([Environment]::GetFolderPath('Desktop')) -Recurse -Filter 'SoundCloud Mod*.lnk')
}

Install $Released '/S' 'the released version installs'
$old = Get-Entry
Assert ($old.Count -eq 1 -and $old[0].DisplayVersion -ne $Version) "it is $($old.DisplayVersion)"
$program = (Get-FileHash $exe).Hash
$shortcuts = (Get-Shortcut).Count
New-Item -ItemType Directory -Force $data | Out-Null
Set-Content "$data\kept.txt" 'the settings of the listener'

# These are the words the updater says: no questions, over the old version, and start the app again.
Install $Setup '/P', '/UPDATE', '/R', '/ARGS' 'the new version installs over it'
$new = Get-Entry
Assert ($new.Count -eq 1) 'the list of programs has the app once'
Assert ($new[0].DisplayVersion -eq $Version) "it is $($new.DisplayVersion) now"
Assert ((Get-FileHash $exe).Hash -ne $program) 'the program is replaced'
Assert (Test-Path "$data\kept.txt") 'the settings are kept'
Assert ((Get-Shortcut).Count -eq $shortcuts) "there are $shortcuts shortcuts, as before"
$lost = Get-Shortcut | Where-Object { -not (Test-Path (New-Object -ComObject WScript.Shell).CreateShortcut($_.FullName).TargetPath) }
Assert (-not $lost) 'every shortcut leads to the app'

Start-Sleep -Seconds 10
$app = Get-Process soundcloud-desktop -ErrorAction SilentlyContinue | Where-Object Path -eq $exe
Assert $app 'the app started by itself and runs'
$app | Stop-Process -Force
