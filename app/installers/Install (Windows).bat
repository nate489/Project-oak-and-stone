@echo off
setlocal DisableDelayedExpansion
call "%~dp0Prepare runtime (Windows).bat"
if errorlevel 1 (
  pause
  exit /b 1
)
call "%~dp0Run (Windows).bat" install
exit /b %ERRORLEVEL%
