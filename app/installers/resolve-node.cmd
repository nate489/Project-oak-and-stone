@echo off
rem Select the private runtime if installed, otherwise a compatible system Node.
set "OAK_NODE="
set "OAK_RUNTIME_ROOT=%LOCALAPPDATA%\OakStoneDashboard\runtime"
if not exist "%OAK_RUNTIME_ROOT%\current.txt" goto system
findstr /r /x "v22\.[0-9][0-9]*\.[0-9][0-9]*" "%OAK_RUNTIME_ROOT%\current.txt" >nul || goto system
set /p OAK_RUNTIME_VERSION=<"%OAK_RUNTIME_ROOT%\current.txt"
if not exist "%OAK_RUNTIME_ROOT%\%OAK_RUNTIME_VERSION%\node.exe" goto system
set "OAK_NODE=%OAK_RUNTIME_ROOT%\%OAK_RUNTIME_VERSION%\node.exe"
exit /b 0
:system
where node >nul 2>nul || exit /b 1
set "OAK_NODE=node"
exit /b 0
