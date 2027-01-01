@echo off
chcp 936 >nul
cd /d "%~dp0"
node scripts\handoff.mjs %*
echo.
pause
