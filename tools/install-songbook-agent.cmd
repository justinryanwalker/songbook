@echo off
REM install-songbook-agent.cmd
REM Registers the songbook agent to start automatically at logon on this machine,
REM then launches it now. Run this once from the tools\ folder (double-click).
REM It uses Task Scheduler so it survives reboots and runs without any user action.
setlocal
cd /d "%~dp0"

set AGENT="%~dp0songbook-agent.ps1"
set TASK=SongbookAgent

echo Installing Songbook agent as a logon task...
schtasks /Create /TN %TASK% /TR "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File %AGENT%" /SC ONLOGON /RL LIMITED /F

if errorlevel 1 (
    echo.
    echo Could not create the task. Run this Command Prompt as Administrator and try again.
    pause
    exit /b 1
)

echo Task created. Starting the agent now...
powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File %AGENT%

echo.
echo Agent is running. It will also start automatically every time you log on.
echo Check tools\songbook-agent.log for its activity.
pause
