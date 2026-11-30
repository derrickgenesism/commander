@echo off
setlocal enabledelayedexpansion
title Daily Command Deck - Windows One-Click Installer

echo ========================================================
echo   ⚡ DAILY COMMAND DECK - 1-CLICK WINDOWS INSTALLER
echo   cmd.flixon.net - Private Executive Flight Deck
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
) else if exist "%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe" (
    set "APP_EXE=%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"
) else if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
    set "APP_EXE=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
)

if "%APP_EXE%"=="" (
    echo [ERROR] Neither Microsoft Edge nor Google Chrome was detected on this PC.
    echo Please install Microsoft Edge or Google Chrome to run the desktop app.
    pause
    exit /b 1
)

echo [OK] Detected Browser Engine: %APP_EXE%

:: App directory in LocalAppData
set "APP_DIR=%LOCALAPPDATA%\DailyCommandDeck"
if not exist "%APP_DIR%" mkdir "%APP_DIR%"

:: Download or copy app icon
set "ICO_FILE=%APP_DIR%\icon.ico"
if exist "%~dp0public\icons\icon.ico" (
    copy /y "%~dp0public\icons\icon.ico" "%ICO_FILE%" >nul
) else if exist "%~dp0public\favicon.ico" (
    copy /y "%~dp0public\favicon.ico" "%ICO_FILE%" >nul
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-WebRequest -Uri 'https://cmd.flixon.net/favicon.ico' -OutFile '%ICO_FILE%' -UseBasicParsing } catch {}"
)

:: Create Windows Shortcuts on Desktop and in Startup folder using powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $d = [Environment]::GetFolderPath('Desktop'); $st = [Environment]::GetFolderPath('Startup'); $t = '%APP_EXE%'; $a = '--app=https://cmd.flixon.net/ --window-size=1360,900'; $ico = '%ICO_FILE%'; $s1 = $ws.CreateShortcut((Join-Path $d 'Daily Command Deck.lnk')); $s1.TargetPath = $t; $s1.Arguments = $a; $s1.Description = 'Daily Command Deck - Executive Cockpit'; if (Test-Path $ico) { $s1.IconLocation = $ico }; $s1.Save(); $s2 = $ws.CreateShortcut((Join-Path $st 'Daily Command Deck.lnk')); $s2.TargetPath = $t; $s2.Arguments = $a; $s2.Description = 'Daily Command Deck - Auto Startup'; if (Test-Path $ico) { $s2.IconLocation = $ico }; $s2.Save(); Write-Host '[OK] Shortcuts created on Desktop and in Windows Startup!';"

echo.
echo ========================================================
echo   ✅ INSTALLATION COMPLETE!
echo.
echo   1. Desktop Shortcut created: 'Daily Command Deck'
echo   2. Auto-Start on Windows boot: ACTIVE
echo      (As soon as your PC boots, it will open directly to your PIN screen!)
echo   3. Online sync: LIVE at https://cmd.flixon.net
echo ========================================================
echo.
echo Launching Daily Command Deck now...
start "" "%APP_EXE%" --app=https://cmd.flixon.net/ --window-size=1360,900
