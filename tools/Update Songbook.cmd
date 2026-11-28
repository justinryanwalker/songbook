@echo off
title Update Songbook
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update-songbook.ps1"
echo.
pause
