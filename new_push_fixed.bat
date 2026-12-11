@echo off
chcp 65001 >nul
python -B "%~dp0tools\daily_publish.py" %*
set "EXIT_CODE=%ERRORLEVEL%"
if /i not "%~1"=="--dry-run" pause
exit /b %EXIT_CODE%
