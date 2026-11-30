@echo off
title Build Daily Command Deck Windows Installer
cd /d "%~dp0desktop"
echo ======================================================
echo   Building Daily Command Deck Windows Setup (.exe)...
echo ======================================================
if not exist "node_modules" (
    echo Installing Desktop dependencies...
    npm install
)
echo Packaging Windows Installer...
npm run build:installer
echo.
echo ======================================================
echo   Done! Installer created in:
echo   %~dp0desktop\dist
echo ======================================================
pause
