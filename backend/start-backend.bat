@echo off
cd /d "%~dp0"
echo Starting FILEMIND backend...
call venv\Scripts\activate.bat
python app.py
pause
