@echo off
cd /d "%~dp0"
echo Starting FILEMIND Tauri frontend (dev mode)...
echo Make sure start-backend.bat is already running!
echo.
npm run tauri dev
pause
