@echo off
setlocal
cd /d "%~dp0"
echo ==========================================
echo   MeraKhana AI - Starting local server
echo ==========================================
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install Node.js LTS first.
  echo Download: https://nodejs.org/
  pause
  exit /b 1
)

echo.
echo Starting server on http://localhost:3000
echo Keep this window open while using the app.
start "" "http://localhost:3000/index.html"
node "local-server.mjs"
if errorlevel 1 (
  echo.
  echo [ERROR] Server stopped with an error.
  pause
)
