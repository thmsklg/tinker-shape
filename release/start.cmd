@echo off
rem Starts Knubbel and opens it in the browser. Designs are kept as files in DATA_DIR.
cd /d "%~dp0"
where node >nul 2>nul || (
  echo Knubbel needs Node.js 22 or newer: https://nodejs.org
  pause
  exit /b 1
)
if not defined PORT set "PORT=8080"
rem The app was called TinkerShape before. Who already has designs there keeps that folder.
if not defined DATA_DIR if not exist "%LOCALAPPDATA%\Knubbel" if exist "%LOCALAPPDATA%\TinkerShape" set "DATA_DIR=%LOCALAPPDATA%\TinkerShape"
if not defined DATA_DIR set "DATA_DIR=%LOCALAPPDATA%\Knubbel"
start "" "http://localhost:%PORT%"
node server.mjs
pause
