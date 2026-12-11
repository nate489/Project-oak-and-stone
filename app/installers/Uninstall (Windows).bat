@echo off
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from nodejs.org, then run this again. & pause & exit /b 1)
cd /d "%USERPROFILE%" & node "%~dp0..\scripts\install.js" uninstall & pause & exit /b
