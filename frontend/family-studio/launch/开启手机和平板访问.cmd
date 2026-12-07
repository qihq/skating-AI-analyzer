@echo off
chcp 65001 >nul
node "%~dp0start.mjs"
if errorlevel 1 goto done
echo 此操作会把家庭片库开放给 Tailscale 规则允许访问此电脑的设备。请确认只有受信的家人可访问。
choice /C YN /M "现在开启吗（Y 开启，N 取消）"
if errorlevel 2 exit /b 0
node "%~dp0family-network.mjs"
:done
pause
