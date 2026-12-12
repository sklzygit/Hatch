@echo off
cd /d "%~dp0"
if not exist node_modules\.bin\vite.cmd (
  call npm.cmd ci
  if errorlevel 1 goto fail
)
call npm.cmd start
if not errorlevel 1 exit /b
:fail
pause
