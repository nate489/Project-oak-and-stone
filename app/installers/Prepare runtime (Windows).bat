@echo off
setlocal DisableDelayedExpansion
set "OAK_APP=%~dp0.."
set "OAK_RUNTIME_SHA=48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e"
set "OAK_ZIP_SHA=97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
set "NODE_OPTIONS="
set "NODE_PATH="
if not exist "%OAK_APP%\scripts\install.js" goto missing
if /i "%PROCESSOR_ARCHITECTURE%"=="AMD64" goto arch_ok
if /i "%PROCESSOR_ARCHITEW6432%"=="AMD64" goto arch_ok
echo This test installer supports Windows x64 only. Contact Green Automations.
goto failed
:arch_ok
echo Checking the portable Node.js runtime...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $app=(Get-Item -LiteralPath $env:OAK_APP).FullName; $runtime=Join-Path $app 'runtime'; $exe=Join-Path $runtime 'node.exe'; $expected=$env:OAK_RUNTIME_SHA; $hashFile=Join-Path $runtime 'sha256.txt'; if(Test-Path -LiteralPath $runtime){if(!(Test-Path -LiteralPath $exe) -or (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected){throw 'Existing runtime does not match the approved version. Extract a fresh ZIP and retry.'}; if(!(Test-Path -LiteralPath $hashFile) -or (Get-Content -LiteralPath $hashFile -Raw).Trim() -ne $expected){throw 'Runtime checksum file missing or invalid. Extract a fresh ZIP and retry.'}; Write-Host 'Runtime ready.'; exit 0}; $stage=Join-Path $app ('.runtime-stage-'+[Guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $stage | Out-Null; try { $zip=Join-Path $stage 'node.zip'; Write-Host 'Downloading official Node.js LTS (first run only)...'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip' -OutFile $zip -TimeoutSec 180; if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant() -ne $env:OAK_ZIP_SHA){throw 'Downloaded ZIP failed verification.'}; Write-Host 'Verified download. Preparing runtime...'; $ready=Join-Path $stage 'ready'; New-Item -ItemType Directory -Path $ready | Out-Null; Add-Type -AssemblyName System.IO.Compression.FileSystem; $archive=[IO.Compression.ZipFile]::OpenRead($zip); try { foreach($name in @('node.exe','LICENSE')) { $entry=$archive.GetEntry(('node-v24.24.0-win-x64/'+$name)); if($null -eq $entry){throw ('Required runtime entry missing: '+$name)}; $dest=Join-Path $ready $(if($name -eq 'LICENSE'){'LICENSE.txt'}else{'node.exe'}); [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,$dest,$false) } } finally { $archive.Dispose() }; $binary=Join-Path $ready 'node.exe'; if((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected){throw 'Node executable failed verification.'}; Set-Content -LiteralPath (Join-Path $ready 'sha256.txt') -Value $expected -Encoding ascii; [IO.Directory]::Move($ready,$runtime); Write-Host 'Runtime ready.' } finally { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }"
if errorlevel 1 goto failed
exit /b 0
:missing
echo Installer files are missing. Extract the entire ZIP first.
:failed
echo Setup stopped. No application installation was started. Contact Green Automations if needed.
exit /b 1
