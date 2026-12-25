@echo off
cd /d "%~dp0"
python tools\daily.py --once
if errorlevel 1 (echo Update failed. The website keeps its earlier numbers. Check your internet connection and try again.) else (echo Done. Refresh the website to see the new matches.)
pause
