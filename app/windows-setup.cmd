@echo off
setlocal DisableDelayedExpansion
set "OAK_PAYLOAD=%~dp0payload"
set "OAK_RUNTIME_ROOT=%LOCALAPPDATA%\OakStoneDashboard\runtime"
if not exist "%OAK_PAYLOAD%\runtime\node.exe" (
  echo Missing bundled runtime. Extract the entire ZIP before running setup.
  pause
  exit /b 1
)
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $source=Join-Path $env:OAK_PAYLOAD 'runtime'; $v=(Get-Content (Join-Path $source 'version.txt') -Raw).Trim(); if($v -notmatch '^v22\.\d+\.\d+$'){throw 'Invalid runtime version'}; $exe=Join-Path $source 'node.exe'; if((Get-AuthenticodeSignature $exe).Status -ne 'Valid'){throw 'Bundled Node signature is not valid'}; $dest=Join-Path $env:OAK_RUNTIME_ROOT $v; New-Item -ItemType Directory -Path $dest -Force | Out-Null; $target=Join-Path $dest 'node.exe'; if(!(Test-Path $target)){Copy-Item $exe $target}; if((Get-FileHash $exe).Hash -ne (Get-FileHash $target).Hash){throw 'Installed runtime differs from bundled runtime'}; Copy-Item (Join-Path $source 'LICENSE') $dest -Force; Set-Content -Path (Join-Path $env:OAK_RUNTIME_ROOT 'current.txt') -Value $v -Encoding ascii"
if errorlevel 1 (
  echo Runtime setup failed. Contact Green Automations.
  pause
  exit /b 1
)
call "%OAK_PAYLOAD%\installers\Install (Windows).bat"
exit /b %errorlevel%
