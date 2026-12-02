@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Build Zoomix Studio (.exe)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18+ is required. Download from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\vite" (
  echo [1/4] Installing web dependencies...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    call npm install --legacy-peer-deps --no-audit --no-fund
  )
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo [2/4] Building web application...
call npm run build
if errorlevel 1 (
  pause
  exit /b 1
)

echo [3/4] Installing Electron packager...
pushd desktop
if not exist "node_modules\electron" (
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    popd
    pause
    exit /b 1
  )
)

echo [4/4] Building Windows .exe ^(portable + installer^)...
call npm run build:win
if errorlevel 1 (
  popd
  echo [ERROR] Failed to build .exe package.
  pause
  exit /b 1
)
popd

echo Done! Your .exe files are ready inside desktop\dist-exe
explorer "%~dp0desktop\dist-exe"
pause
