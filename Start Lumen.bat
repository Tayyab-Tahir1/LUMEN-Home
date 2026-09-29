@echo off
rem Double-click to start Lumen Home on Windows.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launcher\bootstrap.ps1" %*
set "LUMEN_EXIT=%ERRORLEVEL%"
if not "%LUMEN_EXIT%"=="0" (
  echo.
  echo Lumen Home stopped. Read the messages above, then press any key to close this window.
  pause >nul
)
exit /b %LUMEN_EXIT%
