@echo off
setlocal
cd /d "%USERPROFILE%"
powershell.exe -NoProfile -File "%~dp0Setup bundled runtime (Windows).ps1"
set "OAK_EXIT=%ERRORLEVEL%"
if not "%OAK_EXIT%"=="0" echo Setup failed. Contact Green Automations. Do not disable Windows security.
pause
exit /b %OAK_EXIT%
