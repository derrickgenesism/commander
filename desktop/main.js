'use strict';

const { app, BrowserWindow, Tray, Menu, nativeImage, shell, ipcMain } = require('electron');
const path = require('path');

const REMOTE_URL = 'https://cmd.flixon.net';
let mainWindow = null;
let tray = null;
let isQuitting = false;

// Ensure single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'public', 'icons', 'icon-512.png');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 850,
    minWidth: 800,
    minHeight: 600,
    title: 'Daily Command Deck',
    backgroundColor: '#0e1322',
    icon: iconPath,
    show: false, // will show when ready-to-show
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Remove default menu bar for clean app feel
  mainWindow.setMenuBarVisibility(false);

  // Load the web app
  mainWindow.loadURL(REMOTE_URL).catch(() => {
    loadOfflineFallback();
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });

  // Intercept close to minimize to tray instead of quitting
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      if (tray) {
        tray.displayBalloon?.({
          title: 'Daily Command Deck',
          content: 'Commander is still running in your system tray.',
        });
      }
    }
  });

  // Handle load errors gracefully
  mainWindow.webContents.on('did-fail-load', () => {
    loadOfflineFallback();
  });

  // External links opened in browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(REMOTE_URL)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
}

function loadOfflineFallback() {
  const fallbackHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Connecting to Commander...</title>
      <style>
        body {
          background: #0e1322; color: #eef1ff;
          font-family: system-ui, -apple-system, sans-serif;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          height: 100vh; margin: 0; text-align: center; padding: 20px;
        }
        h1 { font-size: 2rem; margin-bottom: 8px; color: #8b93ff; }
        p { color: #9aa5c8; max-width: 480px; line-height: 1.5; margin-bottom: 24px; }
        button {
          background: #4f46e5; color: white; border: none; padding: 12px 24px;
          border-radius: 10px; font-weight: 700; cursor: pointer; font-size: 1rem;
        }
        button:hover { background: #4338ca; }
        .hint { font-size: 0.85rem; color: #5d6785; margin-top: 24px; }
      </style>
    </head>
    <body>
      <h1>⚡ Daily Command Deck</h1>
      <p>Connecting to your personal server at <b>https://cmd.flixon.net</b>...</p>
      <button onclick="location.href='https://cmd.flixon.net'">Retry Connection</button>
      <div class="hint">Ensure your VPS deployment is complete and the Cloudflare DNS record is active.</div>
    </body>
    </html>
  `;
  mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(fallbackHtml));
}

function createTray() {
  const iconPath = path.join(__dirname, '..', 'public', 'icons', 'icon-96.png');
  const trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });

  tray = new Tray(trayIcon);
  tray.setToolTip('Daily Command Deck');

  const contextMenu = Menu.buildFromTemplate([
    {
      label: '⚡ Open Daily Command Deck',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: '🚀 Launch on Windows Startup',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({
          openAtLogin: item.checked,
          path: process.execPath,
        });
      },
    },
    {
      label: '🔄 Reload App',
      click: () => {
        if (mainWindow) mainWindow.loadURL(REMOTE_URL);
      },
    },
    { type: 'separator' },
    {
      label: '❌ Quit Commander',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// Ensure startup on Windows boot is active by default
function setupAutoLaunch() {
  if (!app.isPackaged) return; // avoid setting during development
  const settings = app.getLoginItemSettings();
  if (!settings.openAtLogin) {
    app.setLoginItemSettings({
      openAtLogin: true,
      openAsHidden: false,
      path: process.execPath,
    });
  }
}

app.whenReady().then(() => {
  setupAutoLaunch();
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Keep app running in tray
  }
});
