@echo off
setlocal enabledelayedexpansion
title Daily Command Deck - Windows Setup

echo ========================================================
echo   ⚡ DAILY COMMAND DECK - WINDOWS DESKTOP INSTALLER
echo   cmd.flixon.net - Private Personal Command Center
echo ========================================================
echo.

:: Detect browser executable (Edge or Chrome)
set "APP_EXE="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    set "APP_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
) else if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    set "APP_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
) else if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    set "APP_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
) else if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    set "APP_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
)

if "%APP_EXE%"=="" (
    echo [ERROR] Microsoft Edge or Google Chrome was not found.
    pause
    exit /b 1
)

echo [OK] Browser Engine: %APP_EXE%

:: Icon path
set "ICON_PATH=%~dp0public\icons\icon-512.png"

:: PowerShell script to create Windows shortcuts
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
    "$ws = New-Object -ComObject WScript.Shell; " ^
    "$desktop = [Environment]::GetFolderPath('Desktop'); " ^
    "$startup = [Environment]::GetFolderPath('Startup'); " ^
    "$target = '%APP_EXE%'; " ^
    "$args = '--app=https://cmd.flixon.net/ --window-size=1280,850'; " ^
    "$s1 = $ws.CreateShortcut(\"$desktop\Daily Command Deck.lnk\"); " ^
    "$s1.TargetPath = $target; " ^
    "$s1.Arguments = $args; " ^
    "$s1.Description = 'Daily Command Deck - Personal Cockpit'; " ^
    "$s1.Save(); " ^
    "$s2 = $ws.CreateShortcut(\"$startup\Daily Command Deck.lnk\"); " ^
    "$s2.TargetPath = $target; " ^
    "$s2.Arguments = $args; " ^
    "$s2.Description = 'Daily Command Deck - Auto Startup'; " ^
    "$s2.Save(); " ^
    "Write-Host '[OK] Shortcuts created on Desktop and in Windows Startup!'"

echo.
echo ========================================================
echo   ✅ INSTALLATION COMPLETE!
echo.
echo   1. Desktop Shortcut created: 'Daily Command Deck'
echo   2. Auto-Start on Windows boot: ACTIVE
echo      (Will automatically open and ask for PIN when laptop turns on!)
echo ========================================================
echo.
echo Launching Daily Command Deck now...
start "" "%APP_EXE%" --app=https://cmd.flixon.net/ --window-size=1280,850
