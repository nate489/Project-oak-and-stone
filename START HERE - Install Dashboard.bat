@echo off
setlocal DisableDelayedExpansion
title Oak and Stone Dashboard Setup
echo.
echo   OAK ^& STONE DASHBOARD - Windows setup
echo.
call "%~dp0app\installers\Install (Windows).bat"
exit /b %ERRORLEVEL%
