@echo off
setlocal DisableDelayedExpansion
set "NODE_OPTIONS="
set "NODE_PATH="
set "OAK_LOCAL=%LOCALAPPDATA%"
if not defined OAK_LOCAL set "OAK_LOCAL=%USERPROFILE%\AppData\Local"
set "OAK_RUNTIME=%OAK_LOCAL%\OakStoneDashboard\runtime"
cd /d "%USERPROFILE%" || goto failed
if /i "%~1"=="install" if exist "%~dp0..\runtime\node.exe" goto bundled
if exist "%OAK_RUNTIME%\current.txt" goto installed
where node.exe >nul 2>nul || goto missing
set "OAK_NODE=node.exe"
goto run
:bundled
set "OAK_NODE=%~dp0..\runtime\node.exe"
goto run
:installed
set "OAK_HASH="
findstr /r /x "[0-9a-f][0-9a-f]*" "%OAK_RUNTIME%\current.txt" >nul || goto damaged
set /p "OAK_HASH="<"%OAK_RUNTIME%\current.txt"
if "%OAK_HASH:~63,1%"=="" goto damaged
if not "%OAK_HASH:~64,1%"=="" goto damaged
set "OAK_NODE=%OAK_RUNTIME%\%OAK_HASH%\node.exe"
if not exist "%OAK_NODE%" goto damaged
:run
"%OAK_NODE%" "%~dp0..\scripts\runtime-windows.js" "%~1"
set "OAK_RESULT=%ERRORLEVEL%"
pause
exit /b %OAK_RESULT%
:missing
echo This is an unpackaged developer copy. Ask Green Automations for the complete Windows installer.
goto failed
:damaged
echo The installed runtime is missing or damaged. Ask Green Automations for a fresh installer.
:failed
pause
exit /b 1
