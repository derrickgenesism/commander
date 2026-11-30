# ⚡ Daily Command Deck (Commander)
> Your private, synchronized personal command center on your VPS, laptop, and phone.

---

## 📁 Project Structure

```text
commander/
├── commander-vps.zip       ← Ready-to-deploy zip for your VPS
├── server.js               ← Node.js + Express backend API (Port 3001)
├── db.js                   ← SQLite database layer (/var/www/commander/data/commander.db)
├── package.json            ← Backend dependencies
├── .env.example            ← Environment template (auto-generated on deploy)
├── public/                 ← PWA Frontend (HTML, CSS, JS, Service Worker)
│   ├── index.html          ← Interactive Command Deck with 6-digit PIN screen
│   ├── app.js              ← Complete schedule, target tracker, money log & sync engine
│   ├── sw.js               ← Service Worker for offline mode & Web Push notifications
│   ├── manifest.json       ← PWA install manifest (phone home screen)
│   └── icons/              ← 96x96, 192x192, 512x512 app icons
├── desktop/                ← Native Windows Electron App
│   ├── main.js             ← Auto-start on boot, system tray & native desktop window
│   ├── package.json        ← Electron & electron-builder packaging setup
│   └── preload.js
├── nginx/
│   └── cmd.flixon.net.conf ← Isolated Nginx server block for cmd.flixon.net
├── scripts/
│   ├── setup-vps.sh        ← 1-click VPS installation & PM2 startup script
│   └── generate_icons.py   ← Generates PNG badges
├── run-desktop.bat         ← 1-click launch desktop app locally
└── build-installer.bat     ← 1-click build Windows .exe installer
```

---

## 🚀 Quick Setup: 3 Steps to Go Live

### Step 1: Add Cloudflare DNS Record (30 seconds)
1. Go to your **Cloudflare Dashboard** → click `flixon.net` → **DNS**.
2. Click **Add record**:
   - **Type**: `A`
   - **Name**: `cmd`
   - **IPv4 address**: `161.129.65.113`
   - **Proxy status**: `Proxied` (Orange cloud icon enabled)
3. Click **Save**.

---

### Step 2: Deploy to VPS (1 command)
On your computer terminal (PowerShell or SSH):

```bash
# Upload commander-vps.zip to your VPS root
scp "c:\Users\mutya\Documents\apps\commander\commander-vps.zip" root@161.129.65.113:/root/
```

Then SSH into your VPS:
```bash
ssh root@161.129.65.113
```

Inside your VPS terminal, paste and run:
```bash
mkdir -p /var/www/commander
unzip -o /root/commander-vps.zip -d /var/www/commander
cd /var/www/commander
bash scripts/setup-vps.sh
```

**That's it!** The setup script will automatically:
- Install dependencies
- Generate a secure JWT session secret & VAPID push notification keys
- Configure the isolated Nginx block for `cmd.flixon.net` and reload Nginx
- Launch Commander with PM2 as a 24/7 background service on port 3001
- Initialize the SQLite database at `/var/www/commander/data/commander.db`

---

### Step 3: Access & Set Your 6-Digit PIN
1. Open **`https://cmd.flixon.net`** on any browser.
2. On your very first visit, you will be prompted: **"Set your PIN: Choose a 6-digit PIN"**.
3. Type your 6-digit PIN and confirm it.
4. You are now logged in! Your session token lasts 30 days and syncs across all devices.

---

## 📱 Installing on Your Phone (PWA)

### Android (Chrome / Brave / Edge):
1. Open **`https://cmd.flixon.net`** on your phone.
2. Tap the browser menu (⋮) → **"Install app"** or **"Add to Home screen"**.
3. Tap **"Turn on notifications"** in the top toolbar to enable morning alarms and block-transition alerts.

### iOS (iPhone Safari):
1. Open **`https://cmd.flixon.net`** in Safari.
2. Tap the **Share button** (square with up arrow).
3. Tap **"Add to Home Screen"**.
4. Launch Commander from your home screen and enable notifications.

---

## 💻 Windows Desktop App (Auto-start on boot)

We've provided two easy batch scripts:

- **To run immediately**: Double-click `run-desktop.bat`.
- **To build a setup `.exe` installer**: Double-click `build-installer.bat`. The installer will be generated inside `desktop\dist\`.

### Desktop Features:
- **Auto-starts when your computer turns on** (via Windows login item integration).
- **Runs in your System Tray**: Minimizes to the notification area with a right-click menu to quick-open, reload, or toggle startup.
- **Native notifications & focus**: Never miss your 5:30 AM wake-up or YouTube filming block.

---

## 🔔 Scheduled Notifications (Africa/Kampala EAT Timezone)

| Time | Block Alert | Description |
|---|---|---|
| **5:30 AM** (Mon–Fri) | ⏰ Wake up and move! | Water, workout / walk |
| **6:15 AM** (Mon–Fri) | ✍️ Write your Top 3 | 3 tasks that make today a win |
| **6:30 AM** (Mon–Fri) | 🎬 YouTube time! | Highest energy focus: script, film, edit & post |
| **9:30 AM** (Mon–Fri) | ☕ Breakfast break | Step away from the screen |
| **10:00 AM** (Mon–Fri) | 📺 Rest TV: 10 clips | Cut & schedule 10 clips |
| **12:00 PM** (Mon–Fri) | 🍽️ Lunch break | Rest, recharge |
| **1:00 PM** (Mon–Fri) | 🎬 Flixon: upload 4 movies | 4/day = 20/week target |
| **2:30 PM** (Mon–Fri) | 📱 TikTok: post 1 video | Repurposed clip |
| **3:30 PM** (Mon–Fri) | 🤖 AI premium lessons | Create or assist members |
| **4:30 PM** (Monday) | 🎯 Destiny Matters batch | 4 videos curated & scheduled |
| **4:30 PM** (Friday) | 💰 Money check | Log weekly earnings |
| **5:00 PM** (Mon–Fri) | 🛑 Shutdown time | Log numbers & prep tomorrow |
| **9:30 PM** (Daily) | 🌙 Wind down | Sleep early to wake up strong |
| **Saturday 8:00 AM** | 📋 Saturday catch-up | Buffer building |
| **Saturday 1:00 PM** | 📅 Plan next week | Content topic planning |

---

## 🔒 Security & Isolation
- **100% Isolated from Flixon**: Operates in `/var/www/commander` with its own process, its own Nginx block, and its own SQLite database.
- **Zero Database Conflict**: Uses SQLite (`commander.db`) — completely distinct from Flixon's Supabase connection.
- **Hashed 6-Digit PIN**: Uses bcrypt (12 rounds) and JWT authentication with HTTP-only tokens.
