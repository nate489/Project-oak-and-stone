@echo off
rem Called by the maintenance tools; deliberately do not change the caller's working directory.
set "OAK_NODE="
if not defined LOCALAPPDATA exit /b 1
set "OAK_RUNTIME=%LOCALAPPDATA%\OakStoneDashboardRuntime\node.exe"
if exist "%OAK_RUNTIME%" set "OAK_NODE=%OAK_RUNTIME%"
if defined OAK_NODE exit /b 0
rem Backwards compatibility for existing manual installations.
for /f "delims=" %%N in ('where node.exe 2^>nul') do if not defined OAK_NODE set "OAK_NODE=%%N"
if defined OAK_NODE exit /b 0
echo Dashboard runtime missing. Run the Green Automations Windows setup package.
exit /b 1
