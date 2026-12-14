@echo off
setlocal DisableDelayedExpansion
if not defined LOCALAPPDATA set "LOCALAPPDATA=%USERPROFILE%\AppData\Local"
set "OAK_ROOT=%LOCALAPPDATA%\Programs\OakStoneDashboard"
set "OAK_NODE=node"
if exist "%OAK_ROOT%\runtime.txt" (
  call :runtime
  if errorlevel 1 goto :bad_runtime
) else (
  where node >nul 2>nul
  if errorlevel 1 goto :bad_runtime
)
cd /d "%USERPROFILE%"
"%OAK_NODE%" "%~dp0..\scripts\install.js" uninstall
set "OAK_RC=%ERRORLEVEL%"
pause
exit /b %OAK_RC%
:runtime
set "OAK_HASH="
set /p OAK_HASH=<"%OAK_ROOT%\runtime.txt"
rem Accept only a 64-character lowercase hex runtime directory name.
set OAK_HASH 2>nul | %SystemRoot%\System32\findstr.exe /r /x "OAK_HASH=[0-9a-f][0-9a-f]*" >nul
if errorlevel 1 exit /b 1
if "%OAK_HASH:~63,1%"=="" exit /b 1
if not "%OAK_HASH:~64,1%"=="" exit /b 1
set "OAK_NODE=%OAK_ROOT%\runtime\%OAK_HASH%\node.exe"
if not exist "%OAK_NODE%" exit /b 1
exit /b 0
:bad_runtime
echo The dashboard runtime is unavailable. Contact Green Automations.
pause
exit /b 1
