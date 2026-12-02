@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Zoomix Studio - Windows

if exist "desktop\dist-exe\win-unpacked\Zoomix Studio.exe" (
  start "" "%~dp0desktop\dist-exe\win-unpacked\Zoomix Studio.exe"
  exit /b 0
)

if exist "desktop\node_modules\electron\dist\electron.exe" (
  where node >nul 2>nul
  if not errorlevel 1 (
    if not exist "dist\index.html" (
      echo Building Zoomix Studio desktop bundle...
      call npm run build
    )
    if exist "dist\index.html" (
      start "" "%~dp0desktop\node_modules\electron\dist\electron.exe" "%~dp0desktop"
      exit /b 0
    )
  )
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18+ is not installed on this PC.
  echo Please download and install Node.js LTS from: https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\vite" (
  echo [1/2] Installing dependencies ^(first launch only^)...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Retrying with --legacy-peer-deps...
    call npm install --legacy-peer-deps --no-audit --no-fund
  )
  if errorlevel 1 (
    echo [ERROR] Failed to install packages. Check your internet connection.
    pause
    exit /b 1
  )
)

echo [2/2] Starting Zoomix Studio on http://127.0.0.1:3000 ...
start "Zoomix Studio Server" /min cmd /c "npx vite --port=3000 --host=127.0.0.1 || pause"

powershell -NoProfile -Command "for ($i=0; $i -lt 60; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }; exit 1"

if errorlevel 1 (
  echo [ERROR] Server did not respond on port 3000. Check the minimized "Zoomix Studio Server" window.
  pause
  exit /b 1
)

REM Launch in standalone Windows 11 App Window via built-in Microsoft Edge or Chrome
where msedge >nul 2>nul
if not errorlevel 1 (
  start "" msedge --app="http://127.0.0.1:3000"
  exit /b 0
)

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="http://127.0.0.1:3000"
  exit /b 0
)

if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="http://127.0.0.1:3000"
  exit /b 0
)

start "" "http://127.0.0.1:3000"
