@echo off
setlocal
title GPT-SoVITS 9880 (age12)
cd /d "%~dp0"

echo ================================================================
echo   GPT-SoVITS - age12 定稿音色
echo   端口 9880 - 加载约 40 秒
echo   关掉这个窗口就会停止这个音色，voxd 会退回 Piper
echo ================================================================
echo.

if not exist logs mkdir logs
if not exist logs\gsv mkdir logs\gsv
rem rotate logs at startup when larger than 5MB
powershell -NoProfile -Command "foreach($f in @('logs\gsv\api.out.log','logs\gsv\api.err.log')){ if((Test-Path $f) -and ((Get-Item $f).Length -gt 5MB)){ Move-Item -Force $f ($f + '.1') } }"
set PYTHONPATH=%CD%\vendor\GPT-SoVITS\code\GPT_SoVITS;%CD%\vendor\GPT-SoVITS\code
set PATH=%CD%\tools\bin;%PATH%
set PYTHONIOENCODING=utf-8

cd /d "%~dp0vendor\GPT-SoVITS\code"
set CUDAGraph=0
"%~dp0.venv-gsv\Scripts\python.exe" -s api_v2.py -a 127.0.0.1 -p 9880 -c "%~dp0logs\gsv\tts_infer.yaml" >> "%~dp0logs\gsv\api.out.log" 2>> "%~dp0logs\gsv\api.err.log"

echo.
echo [gsv] 已退出，退出码 %errorlevel%
pause
