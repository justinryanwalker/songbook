@echo off
title Publish Songbook app changes
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish-app.ps1"
echo.
pause
