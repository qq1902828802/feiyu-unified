@echo off
chcp 936 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0导入数据整包.ps1" %*
echo.
pause
