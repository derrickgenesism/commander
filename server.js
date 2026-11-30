'use strict';

// ── Env ────────────────────────────────────────────────────────────────────
require('fs').existsSync('.env') && require('fs').readFileSync('.env','utf8')
  .split('\n').forEach(l => {
    const m = l.match(/^([^#=\s][^=]*)=(.*)$/);
    if (m) process.env[m[1].trim()] = m[2].trim();
  });

const express  = require('express');
const path     = require('path');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const webpush  = require('web-push');
const cron     = require('node-cron');
const helmet   = require('helmet');
const cors     = require('cors');
const { db, initDB } = require('./db');

const app  = express();
const PORT = process.env.PORT || 3001;
const SECRET = process.env.JWT_SECRET || 'change-this-secret';

const VAPID_PUBLIC  = process.env.VAPID_PUBLIC_KEY  || '';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_EMAIL   = process.env.VAPID_EMAIL || 'mailto:admin@flixon.net';

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC, VAPID_PRIVATE);
  console.log('[PUSH] VAPID configured ✅');
} else {
  console.log('[PUSH] No VAPID keys — push notifications disabled (run: npm run setup-vapid)');
}

// ── Middleware ─────────────────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      styleSrc:  ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://fonts.gstatic.com"],
      fontSrc:   ["'self'", "https://fonts.gstatic.com"],
      connectSrc:["'self'"],
      imgSrc:    ["'self'", "data:", "https:"],
      workerSrc: ["'self'"],
    }
  }
}));
app.use(cors({
  origin: ['https://cmd.flixon.net', 'http://localhost:3001', 'http://127.0.0.1:3001'],
  credentials: true
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: '1h',
  setHeaders(res, filePath) {
    if (filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
    if (filePath.endsWith('manifest.json')) res.setHeader('Cache-Control', 'no-cache');
  }
}));

// ── Auth middleware ────────────────────────────────────────────────────────
function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired — please log in again' });
  }
}

// ══════════════════════════════════════════════════════════════════════════
//  AUTH ROUTES
// ══════════════════════════════════════════════════════════════════════════

/** Check whether the PIN has been configured yet */
app.get('/api/status', (_req, res) => {
  const pinRow = db.prepare('SELECT id FROM pin LIMIT 1').get();
  res.json({ pinSet: !!pinRow, version: '1.0.0' });
});

/** First-run: set the 6-digit PIN */
app.post('/api/auth/setup', (req, res) => {
  const existing = db.prepare('SELECT id FROM pin LIMIT 1').get();
  if (existing) return res.status(400).json({ error: 'PIN already configured' });

  const { pin } = req.body;
  if (!pin || !/^\d{6}$/.test(String(pin))) {
    return res.status(400).json({ error: 'PIN must be exactly 6 digits' });
  }

  const hash = bcrypt.hashSync(String(pin), 12);
  db.prepare('INSERT INTO pin (id, hash, created_at) VALUES (1, ?, ?)').run(hash, Date.now());

  const token = jwt.sign({ sub: 'commander' }, SECRET, { expiresIn: '30d' });
  console.log('[AUTH] PIN configured — first login granted');
  res.json({ token, vapidPublicKey: VAPID_PUBLIC });
});

/** Login with 6-digit PIN */
app.post('/api/auth/login', (req, res) => {
  const { pin } = req.body;
  if (!pin) return res.status(400).json({ error: 'PIN required' });

  const row = db.prepare('SELECT hash FROM pin WHERE id = 1').get();
  if (!row) return res.status(400).json({ error: 'PIN not set up yet' });

  if (!bcrypt.compareSync(String(pin), row.hash)) {
    return res.status(401).json({ error: 'Incorrect PIN' });
  }

  const token = jwt.sign({ sub: 'commander' }, SECRET, { expiresIn: '30d' });
  res.json({ token, vapidPublicKey: VAPID_PUBLIC });
});

/** Change PIN (requires current PIN) */
app.post('/api/auth/change-pin', auth, (req, res) => {
  const { currentPin, newPin } = req.body;
  const row = db.prepare('SELECT hash FROM pin WHERE id = 1').get();
  if (!bcrypt.compareSync(String(currentPin), row.hash)) {
    return res.status(401).json({ error: 'Current PIN incorrect' });
  }
  if (!newPin || !/^\d{6}$/.test(String(newPin))) {
    return res.status(400).json({ error: 'New PIN must be 6 digits' });
  }
  const hash = bcrypt.hashSync(String(newPin), 12);
  db.prepare('UPDATE pin SET hash = ? WHERE id = 1').run(hash);
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════════
//  SYNC — returns all data in one shot (fast, offline-friendly)
// ══════════════════════════════════════════════════════════════════════════
app.get('/api/sync', auth, (_req, res) => {
  const tasks   = db.prepare('SELECT day_key, block_id, done FROM task_completions').all();
  const targets = db.prepare('SELECT week_key, target_id, count FROM weekly_counts').all();
  const money   = db.prepare('SELECT id, day_key, source, amount, created_at FROM money_log ORDER BY created_at DESC').all();
  const top3    = db.prepare('SELECT day_key, task_a, task_b, task_c FROM top3').all();
  res.json({ tasks, targets, money, top3, synced_at: Date.now() });
});

// ══════════════════════════════════════════════════════════════════════════
//  TASK COMPLETIONS
// ══════════════════════════════════════════════════════════════════════════
app.post('/api/tasks', auth, (req, res) => {
  const { day_key, block_id, done } = req.body;
  if (!day_key || !block_id) return res.status(400).json({ error: 'Missing day_key or block_id' });

  if (done) {
    db.prepare(`
      INSERT OR REPLACE INTO task_completions (day_key, block_id, done, updated_at)
      VALUES (?, ?, 1, ?)
    `).run(day_key, block_id, Date.now());
  } else {
    db.prepare('DELETE FROM task_completions WHERE day_key = ? AND block_id = ?').run(day_key, block_id);
  }
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════════
//  WEEKLY TARGETS
// ══════════════════════════════════════════════════════════════════════════
app.post('/api/targets', auth, (req, res) => {
  const { week_key, target_id, count } = req.body;
  if (!week_key || !target_id || count === undefined) {
    return res.status(400).json({ error: 'Missing fields' });
  }
  db.prepare(`
    INSERT OR REPLACE INTO weekly_counts (week_key, target_id, count, updated_at)
    VALUES (?, ?, ?, ?)
  `).run(week_key, target_id, Math.max(0, Number(count)), Date.now());
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════════
//  MONEY LOG
// ══════════════════════════════════════════════════════════════════════════
app.post('/api/money', auth, (req, res) => {
  const { day_key, source, amount } = req.body;
  if (!day_key || !source || !(Number(amount) > 0)) {
    return res.status(400).json({ error: 'Missing or invalid fields' });
  }
  const r = db.prepare(`
    INSERT INTO money_log (day_key, source, amount, created_at) VALUES (?, ?, ?, ?)
  `).run(day_key, source, Number(amount), Date.now());
  res.json({ ok: true, id: r.lastInsertRowid });
});

app.delete('/api/money/:id', auth, (req, res) => {
  db.prepare('DELETE FROM money_log WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════════
//  TOP 3
// ══════════════════════════════════════════════════════════════════════════
app.post('/api/top3', auth, (req, res) => {
  const { day_key, task_a, task_b, task_c } = req.body;
  if (!day_key) return res.status(400).json({ error: 'Missing day_key' });
  db.prepare(`
    INSERT OR REPLACE INTO top3 (day_key, task_a, task_b, task_c, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(day_key, task_a || '', task_b || '', task_c || '', Date.now());
  res.json({ ok: true });
});

// ══════════════════════════════════════════════════════════════════════════
//  PUSH NOTIFICATIONS
// ══════════════════════════════════════════════════════════════════════════
app.get('/api/vapid-public-key', (_req, res) => {
  res.json({ key: VAPID_PUBLIC });
});

app.post('/api/push/subscribe', auth, (req, res) => {
  const { subscription, device_name } = req.body;
  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ error: 'Missing subscription' });
  }
  db.prepare(`
    INSERT OR REPLACE INTO push_subscriptions (endpoint, subscription, device_name, created_at)
    VALUES (?, ?, ?, ?)
  `).run(subscription.endpoint, JSON.stringify(subscription), device_name || 'Unknown', Date.now());
  console.log('[PUSH] Device subscribed:', device_name || 'Unknown');
  res.json({ ok: true });
});

app.delete('/api/push/unsubscribe', auth, (req, res) => {
  const { endpoint } = req.body;
  if (endpoint) db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
  res.json({ ok: true });
});

/** Send a test push to verify setup */
app.post('/api/push/test', auth, (_req, res) => {
  sendPushToAll('✅ Commander Notifications', 'Push notifications are working!', { type: 'test' });
  res.json({ ok: true });
});

// ── Push helper ──────────────────────────────────────────────────────────
function sendPushToAll(title, body, data = {}) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return;
  const subs = db.prepare('SELECT endpoint, subscription FROM push_subscriptions').all();
  if (!subs.length) return;

  const payload = JSON.stringify({ title, body, icon: '/icons/icon-192.png', badge: '/icons/icon-96.png', ...data });

  subs.forEach(row => {
    try {
      const sub = JSON.parse(row.subscription);
      webpush.sendNotification(sub, payload).catch(err => {
        // Remove expired/invalid subscriptions
        if (err.statusCode === 410 || err.statusCode === 404) {
          db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(row.endpoint);
          console.log('[PUSH] Removed dead subscription');
        } else {
          console.error('[PUSH] Error:', err.message);
        }
      });
    } catch (e) {
      console.error('[PUSH] Parse error:', e.message);
    }
  });
}

// ══════════════════════════════════════════════════════════════════════════
//  SCHEDULED NOTIFICATIONS  (All times in EAT = UTC+3)
//  cron runs in the TZ set via process.env.TZ = 'Africa/Kampala'
// ══════════════════════════════════════════════════════════════════════════
const SCHEDULES = [
  // ── Weekdays (Mon–Fri) ──────────────────────────────────────────────────
  { cron: '30 5 * * 1-5',  title: '⏰ Wake up and move!',          body: 'Water first, then 20–30 min workout or walk. Best day starts NOW.' },
  { cron: '15 6 * * 1-5',  title: '✍️ Write your Top 3',           body: 'Three tasks that make today a win. Set them now.' },
  { cron: '30 6 * * 1-5',  title: '🎬 YouTube time!',              body: 'Script, film, edit and post 1 video. Highest energy goes here.' },
  { cron: '30 9 * * 1-5',  title: '☕ Breakfast break',            body: 'Step away from the screen. You earned it.' },
  { cron: '0 10 * * 1-5',  title: '📺 Rest TV: 10 clips',          body: 'Cut 10 clips and schedule them for tomorrow on FB, IG, YT & TT.' },
  { cron: '0 12 * * 1-5',  title: '🍽️ Lunch break',               body: 'No phone scrolling for work. Eat. Rest.' },
  { cron: '0 13 * * 1-5',  title: '🎬 Flixon: upload 4 movies',   body: '4 a day × 5 days = 20 this week. Keep the streak.' },
  { cron: '30 14 * * 1-5', title: '📱 TikTok: post 1 video',       body: 'Repurpose a clip from today\'s YouTube. Quick win.' },
  { cron: '30 15 * * 1-5', title: '🤖 AI premium lessons',         body: 'Create a new lesson or answer your members.' },
  { cron: '30 16 * * 1',   title: '🎯 Destiny Matters batch',      body: 'Find 4 videos, cut clips, schedule across the week.' },
  { cron: '30 16 * * 5',   title: '💰 Money check!',               body: 'Open Commander and log this week\'s earnings. How did you do?' },
  { cron: '0 17 * * 1-5',  title: '🛑 Shutdown time',              body: 'Log your numbers and write tomorrow\'s list.' },
  // ── Every day ───────────────────────────────────────────────────────────
  { cron: '30 21 * * *',   title: '🌙 Wind down — sleep soon',     body: 'Rest. Sleep = tomorrow\'s fuel. You did good today.' },
  // ── Saturday ────────────────────────────────────────────────────────────
  { cron: '0 8 * * 6',     title: '📋 Saturday catch-up',          body: 'Finish anything you missed. Build your YouTube & Flixon buffer.' },
  { cron: '0 13 * * 6',    title: '📅 Plan next week',             body: 'List YouTube topics, lessons, and Rest TV shows to clip.' },
];

SCHEDULES.forEach(({ cron: schedule, title, body }) => {
  cron.schedule(schedule, () => {
    console.log(`[CRON] Sending: ${title}`);
    sendPushToAll(title, body, { type: 'schedule' });
  }, { timezone: 'Africa/Kampala' });
});

console.log(`[CRON] ${SCHEDULES.length} scheduled notifications active (EAT/Africa/Kampala)`);

// ── SPA fallback ─────────────────────────────────────────────────────────
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────────────────
initDB();
app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n🚀 Commander running → http://127.0.0.1:${PORT}`);
  console.log(`   Public URL         → https://cmd.flixon.net\n`);
});
