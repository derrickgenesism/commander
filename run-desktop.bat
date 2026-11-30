@echo off
title Daily Command Deck - Desktop
cd /d "%~dp0desktop"
echo ======================================================
echo   Launching Daily Command Deck Desktop App...
echo ======================================================
if not exist "node_modules" (
    echo Installing Desktop dependencies (first time only)...
    npm install
)
npm start
