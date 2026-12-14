@echo off
setlocal DisableDelayedExpansion
call "%~dp0resolve-node.cmd"
if errorlevel 1 (echo Node.js is missing. Use the complete Windows setup package from Green Automations. & pause & exit /b 1)
cd /d "%USERPROFILE%"
"%OAK_NODE%" "%~dp0..\scripts\install.js" uninstall
set "OAK_EXIT=%errorlevel%"
pause
exit /b %OAK_EXIT%
