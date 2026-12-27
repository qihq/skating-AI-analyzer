@echo off
setlocal
set "STUDIO_SITE="
node "%~dp0..\..\frontend\family-studio\checks\synthetic.cjs" --open
if errorlevel 1 pause
