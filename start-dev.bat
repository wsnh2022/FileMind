@echo off
cd /d "%~dp0"

echo [1/2] Starting FILEMIND backend...
start "FILEMIND Backend" cmd /k "cd /d %~dp0backend && call venv\Scripts\activate.bat && python app.py"

echo Waiting for backend to initialize...
timeout /t 4 /nobreak >nul

echo [2/2] Starting Tauri frontend...
npm run tauri dev
pause
