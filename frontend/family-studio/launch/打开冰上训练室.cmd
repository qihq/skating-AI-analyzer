@echo off
chcp 65001 >nul
node "%~dp0start.mjs"
if errorlevel 1 (
 pause
 exit /b 1
)
start "" "http://127.0.0.1:27881/review"
