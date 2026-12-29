# This lifecycle test deliberately runs only in an ephemeral Windows VM.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:RUNNER_OS -cne 'Windows') {
  throw 'Installer tests require a disposable GitHub-hosted Windows runner.'
}

$root = Split-Path $PSScriptRoot -Parent
$manifest = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$installer = Join-Path $root 'dist\ClassIsland-Setup-x64.exe'
$desktop = [Environment]::GetFolderPath('DesktopDirectory', 'Create')
$programs = [Environment]::GetFolderPath('Programs', 'Create')
$links = @((Join-Path $desktop 'Class Island.lnk'), (Join-Path $programs 'Class Island.lnk'))
$data = Join-Path $env:APPDATA $manifest.name
$schedule = Join-Path $data 'class-island-data.json'
function Read-Login {
  [Microsoft.Win32.Registry]::GetValue('HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run', $manifest.build.appId, $null)
}
function Run-Silent([string]$exe) {
  $p = Start-Process -FilePath $exe -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "$exe exited $($p.ExitCode)" }
}
function Set-TestLogin([string]$mode) {
  & node (Join-Path $root 'node_modules\electron\cli.js') (Join-Path $PSScriptRoot 'verify-installed-login.js') $appExe $mode
  if ($LASTEXITCODE -ne 0) { throw "Login toggle failed: $mode ($LASTEXITCODE)" }
}
foreach ($item in ($links + @($data))) {
  if (Test-Path -LiteralPath $item) { throw "Existing profile or install: $item" }
}
if ($null -ne (Read-Login)) { throw 'Refusing to use a pre-existing login item' }
Run-Silent $installer

$shell = New-Object -ComObject WScript.Shell
$targets = foreach ($link in $links) {
  if (!(Test-Path -LiteralPath $link -PathType Leaf)) { throw "Shortcut missing: $link" }
  $shell.CreateShortcut($link).TargetPath
}
$appExe = (Resolve-Path -LiteralPath $targets[0]).Path
$localRoot = (Resolve-Path -LiteralPath $env:LOCALAPPDATA).Path + '\'
if ($appExe -ne $targets[1] -or !$appExe.StartsWith($localRoot, [StringComparison]::OrdinalIgnoreCase) -or
    (Split-Path -Leaf $appExe) -ne 'Class Island.exe') { throw "Unexpected shortcut targets: $targets" }
$installed = Split-Path -Parent $appExe
$uninstaller = Join-Path $installed 'Uninstall Class Island.exe'
if (!(Test-Path -LiteralPath $uninstaller -PathType Leaf)) { throw 'Missing uninstaller' }
foreach ($file in @('Class Island.exe', 'resources\app.asar', 'resources\ocr\eng.traineddata.gz', 'resources\ocr\chi_sim.traineddata.gz')) {
  $source = (Get-FileHash -LiteralPath (Join-Path $root "dist\win-unpacked\$file")).Hash
  if ($source -ne (Get-FileHash -LiteralPath (Join-Path $installed $file)).Hash) { throw "Bad installed payload: $file" }
}
if ($null -ne (Read-Login)) { throw 'Installer opted into startup without consent' }
Write-Output 'PASS per-user install, Desktop and Start menu links, executable, ASAR and OCR models'

# Exercise the real API with the installed target, then independently inspect
# this disposable user's OS value. Never change a developer's login settings.
try {
  Set-TestLogin 'enable'
  $command = Read-Login
  if (!$command -or $command -notin @("""$appExe"" --hidden-start", """$appExe"" ""--hidden-start""")) {
    throw "Unexpected login command: $command"
  }
} finally {
  if ($null -ne (Read-Login)) { Set-TestLogin 'disable' }
}
if ($null -ne (Read-Login)) { throw 'Disabling the login item left a registry value' }
Write-Output 'PASS Windows login opt-in, installed executable path, hidden argument and opt-out'

# Only the newly launched smoke-test process is stopped, never by process name.
$owned = Start-Process -FilePath $appExe -ArgumentList @('--hidden-start', '--mute-audio', "--user-data-dir=""$data""") -WindowStyle Hidden -PassThru
try {
  $until = [DateTime]::UtcNow.AddSeconds(45)
  while (!(Test-Path -LiteralPath $schedule -PathType Leaf) -and !$owned.HasExited -and [DateTime]::UtcNow -lt $until) {
    Start-Sleep -Milliseconds 250
  }
  Start-Sleep -Seconds 2
  if ($owned.HasExited -or $owned.MainWindowHandle -ne [IntPtr]::Zero) { throw 'Installed tray launch failed or opened a window' }
  $state = Get-Content -LiteralPath $schedule -Raw | ConvertFrom-Json
  if ($state.settings.launchAtLogin -ne $false -or $state.courses.Count -ne 0) { throw 'Wrong first launch defaults' }
  $before = (Get-FileHash -LiteralPath $schedule).Hash
  Write-Output 'PASS real hidden-start launch, new local schedule, no automatic registration'
} finally {
  if (!$owned.HasExited) { $owned.Kill($true); $owned.WaitForExit() }
}

Run-Silent $uninstaller
foreach ($item in ($links + @($appExe, $uninstaller))) {
  if (Test-Path -LiteralPath $item) { throw "Uninstall left an app file: $item" }
}
if ($null -ne (Read-Login) -or $before -ne (Get-FileHash -LiteralPath $schedule).Hash) {
  throw 'Uninstall changed the local timetable or startup settings'
}
Write-Output 'PASS uninstall removed both shortcuts and binaries; schedule survived byte-for-byte'
