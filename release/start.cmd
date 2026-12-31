@echo off
rem Starts TinkerShape and opens it in the browser. Designs are kept as files in DATA_DIR.
cd /d "%~dp0"
where node >nul 2>nul || (
  echo TinkerShape needs Node.js 22 or newer: https://nodejs.org
  pause
  exit /b 1
)
if not defined PORT set "PORT=8080"
if not defined DATA_DIR set "DATA_DIR=%LOCALAPPDATA%\TinkerShape"
start "" "http://localhost:%PORT%"
node server.mjs
pause
