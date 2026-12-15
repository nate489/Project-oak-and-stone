@echo off
setlocal
call "%~dp0Find runtime (Windows).bat"
if errorlevel 1 (pause & exit /b 1)
cd /d "%USERPROFILE%"
"%OAK_NODE%" "%~dp0..\scripts\install.js" uninstall
set "OAK_EXIT=%ERRORLEVEL%"
pause
exit /b %OAK_EXIT%
