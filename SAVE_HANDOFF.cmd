@echo off
cd /d "%~dp0"
"%~dp0.venv\Scripts\python.exe" "%~dp0scripts\account_handoff.py" %*
if errorlevel 1 (
  echo Handoff failed. Keep this window open and review the error above.
  pause
  exit /b 1
)
echo.
echo Open .local\handoff\PASTE_IN_NEW_ACCOUNT.txt and paste it into the new account.
pause
