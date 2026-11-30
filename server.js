'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Load .env if present (zero-dependency)
try {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    const lines = fs.readFileSync(envFile, 'utf8').split('\n');
    for (const line of lines) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].trim().replace(/^['"](.*)['"]$/, '$1');
      }
    }
  }
} catch (e) {}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : (process.platform === 'win32' ? 3000 : 3001);
const DATA_DIR = path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DB_FILE = path.join(DATA_DIR, 'store.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ── Database (Zero-dependency, persistent JSON store) ─────────────────────
let db = {
  pinHash: hashPin('123456'), // Default PIN 123456 pre-configured!
  tasks: {},                  // 'YYYY-MM-DD:block_id' -> 1
  targets: {},                // 'YYYY-MM-DD:target_id' -> number
  money: [],                  // [{ id, day_key, source, amount, created_at }]
  top3: {},                   // 'YYYY-MM-DD' -> { task_a, task_b, task_c }
  beams: [],                  // [{ id, text, sender, created_at }] Cross-device sync
  journals: {},               // 'YYYY-MM-DD' -> { text, rating, updated_at }
  customSchedules: null,      // custom day-by-day timetable
  customTargets: null,        // custom weekly targets
  customHabits: null,         // custom daily habits
  goals: [],                  // [{ id, title, cat, current, target, unit, deadline, updated_at }]
  health: {},                 // 'YYYY-MM-DD' -> { water, sleepHrs, sleepQuality, workout, workoutMins, energy, notes }
  videos: [],                 // [{ id, title, platform, stage, hook, notes, created_at }] Creator Pipeline
  series: [],                 // [{ id, title, platform, totalEps, currentEp, episodes: [], status }]
  liveStreams: [],            // [{ id, title, platform, scheduledTime, talkingPoints: [], status }]
  ideasVault: [],             // [{ id, title, platform, format, seriesId, notes, priority, weekKey, created_at }]
  discoveryDeck: [],          // [{ id, title, hook, value, category, platform, viralScore, status, inVault }]
};

const DECK_FILE = path.join(DATA_DIR, 'discovery_deck.json');
function getInitialDeck() {
  if (fs.existsSync(DECK_FILE)) {
    try {
      const rawDeck = JSON.parse(fs.readFileSync(DECK_FILE, 'utf8'));
      return [...(rawDeck.tiktok || []), ...(rawDeck.youtube || [])];
    } catch (e) {
      console.warn('[Deck] Could not parse discovery_deck.json:', e);
    }
  }
  return [];
}

if (fs.existsSync(DB_FILE)) {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    db = Object.assign(db, JSON.parse(raw));
  } catch (e) {
    console.warn('[DB] Could not parse existing store.json, using defaults.');
  }
} else {
  saveDB();
}

if (!db.discoveryDeck || db.discoveryDeck.length === 0) {
  db.discoveryDeck = getInitialDeck();
}

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  } catch (e) {
    console.error('[DB] Save error:', e);
  }
}

function hashPin(pin) {
  return crypto.createHash('sha256').update(String(pin) + 'commander_salt_99').digest('hex');
}

// ── Helper: Serve Static Files ─────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.bat':  'application/x-msdos-program',
};

function serveStatic(req, res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';

  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(filePath).pipe(res);
}

// ── Helper: JSON Request Parser ────────────────────────────────────────────
function parseJSON(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { resolve({}); }
    });
  });
}

function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

// ── HTTP Server ────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  // Handle CORS Pre-flight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    });
    return res.end();
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  // ── API ROUTES ───────────────────────────────────────────────────────────
  if (pathname.startsWith('/api/')) {
    // 1. Status
    if (pathname === '/api/status' && req.method === 'GET') {
      return sendJSON(res, 200, { pinSet: true, version: '1.0.0' });
    }

    // 2. Setup PIN
    if (pathname === '/api/auth/setup' && req.method === 'POST') {
      const { pin } = await parseJSON(req);
      if (!pin || !/^\d{6}$/.test(String(pin))) {
        return sendJSON(res, 400, { error: 'PIN must be 6 digits' });
      }
      db.pinHash = hashPin(pin);
      saveDB();
      return sendJSON(res, 200, { token: 'commander_local_token', ok: true });
    }

    // 3. Login
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const { pin } = await parseJSON(req);
      if (hashPin(pin) === db.pinHash) {
        return sendJSON(res, 200, { token: 'commander_local_token', ok: true });
      } else {
        return sendJSON(res, 401, { error: 'Incorrect PIN. Default is 123456' });
      }
    }

    // 4. Change PIN
    if (pathname === '/api/auth/change-pin' && req.method === 'POST') {
      const { currentPin, newPin } = await parseJSON(req);
      if (hashPin(currentPin) !== db.pinHash) {
        return sendJSON(res, 401, { error: 'Current PIN is incorrect' });
      }
      if (!newPin || !/^\d{6}$/.test(String(newPin))) {
        return sendJSON(res, 400, { error: 'New PIN must be 6 digits' });
      }
      db.pinHash = hashPin(newPin);
      saveDB();
      return sendJSON(res, 200, { ok: true });
    }

    // 5. Sync (Get / Save all data)
    if (pathname === '/api/sync') {
      if (req.method === 'POST') {
        const body = await parseJSON(req);
        if (body.mem) {
          db.mem = body.mem;
          if (body.mem.tasks) db.tasks = Object.assign({}, db.tasks || {}, body.mem.tasks);
          if (body.mem.targets) db.targets = Object.assign({}, db.targets || {}, body.mem.targets);
          if (body.mem.money) db.money = body.mem.money;
          if (body.mem.top3) db.top3 = Object.assign({}, db.top3 || {}, body.mem.top3);
          if (body.mem.goals) db.goals = body.mem.goals;
          if (body.mem.health) db.health = Object.assign({}, db.health || {}, body.mem.health);
          if (body.mem.ideasVault) db.ideasVault = body.mem.ideasVault;
          if (body.mem.videos) db.videos = body.mem.videos;
          if (body.mem.series) db.series = body.mem.series;
          if (body.mem.liveStreams) db.liveStreams = body.mem.liveStreams;
          saveDB();
        }
        return sendJSON(res, 200, { ok: true });
      }
      return sendJSON(res, 200, {
        mem: db.mem || null,
        synced_at: Date.now(),
      });
    }

    // 6. Update Task
    if (pathname === '/api/tasks' && req.method === 'POST') {
      const { day_key, block_id, done } = await parseJSON(req);
      const key = `${day_key}:${block_id}`;
      if (!db.tasks) db.tasks = {};
      if (done) db.tasks[key] = 1;
      else delete db.tasks[key];
      if (db.mem) {
        if (!db.mem.tasks) db.mem.tasks = {};
        if (done) db.mem.tasks[key] = 1;
        else delete db.mem.tasks[key];
      }
      saveDB();
      return sendJSON(res, 200, { ok: true });
    }

    // 7. Update Targets
    if (pathname === '/api/targets' && req.method === 'POST') {
      const { week_key, target_id, count } = await parseJSON(req);
      const key = `${week_key}:${target_id}`;
      db.targets[key] = Math.max(0, Number(count));
      saveDB();
      return sendJSON(res, 200, { ok: true });
    }

    // 8. Add Money
    if (pathname === '/api/money' && req.method === 'POST') {
      const { day_key, source, amount } = await parseJSON(req);
      const item = {
        id: Date.now(),
        day_key,
        source,
        amount: Number(amount),
        created_at: Date.now(),
      };
      db.money.unshift(item);
      saveDB();
      return sendJSON(res, 200, { ok: true, id: item.id });
    }

    // 9. Delete Money
    if (pathname.startsWith('/api/money/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/money/', '');
      db.money = db.money.filter(m => String(m.id) !== id);
      saveDB();
      return sendJSON(res, 200, { ok: true });
    }

    // 10. Update Top 3
    if (pathname === '/api/top3' && req.method === 'POST') {
      const { day_key, task_a, task_b, task_c } = await parseJSON(req);
      db.top3[day_key] = { task_a: task_a || '', task_b: task_b || '', task_c: task_c || '' };
      saveDB();
      return sendJSON(res, 200, { ok: true });
    }

    // 11. Cross-Device Beam (Instant sync of text/links between PC and phone)
    if (pathname === '/api/beam') {
      if (req.method === 'POST') {
        const { text, sender } = await parseJSON(req);
        if (typeof text === 'string') {
          const item = {
            id: Date.now(),
            text: text.trim(),
            sender: sender || 'device',
            created_at: Date.now(),
          };
          if (!db.beams) db.beams = [];
          db.beams.unshift(item);
          if (db.beams.length > 50) db.beams = db.beams.slice(0, 50);
          saveDB();
          return sendJSON(res, 200, { ok: true, beam: item });
        }
      }
      return sendJSON(res, 200, {
        beams: db.beams || [],
        latest: (db.beams && db.beams[0]) ? db.beams[0] : null,
      });
    }

    // 12. Delete Beam Item
    if (pathname.startsWith('/api/beam/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/beam/', '');
      if (db.beams) {
        db.beams = db.beams.filter(b => String(b.id) !== id);
        saveDB();
      }
      return sendJSON(res, 200, { ok: true });
    }

    // 13. Daily Journal & Reflection (per date)
    if (pathname === '/api/journal') {
      if (req.method === 'POST') {
        const { date, text, rating } = await parseJSON(req);
        if (date) {
          if (!db.journals) db.journals = {};
          db.journals[date] = { text: text || '', rating: rating || '', updated_at: Date.now() };
          saveDB();
          return sendJSON(res, 200, { ok: true, journal: db.journals[date] });
        }
      }
      const date = url.searchParams.get('date');
      return sendJSON(res, 200, {
        journal: (db.journals && date) ? (db.journals[date] || null) : null,
        all: db.journals || {}
      });
    }

    // 14. Dynamic Custom Schedules (User customizable blocks per day)
    if (pathname === '/api/schedule') {
      if (req.method === 'POST') {
        const { schedules } = await parseJSON(req);
        if (schedules) {
          db.customSchedules = schedules;
          saveDB();
          return sendJSON(res, 200, { ok: true });
        }
      }
      return sendJSON(res, 200, { schedules: db.customSchedules || null });
    }

    // 15. Dynamic Custom Targets (User customizable targets)
    if (pathname === '/api/targets/config') {
      if (req.method === 'POST') {
        const { targets } = await parseJSON(req);
        if (targets) {
          db.customTargets = targets;
          saveDB();
          return sendJSON(res, 200, { ok: true });
        }
      }
      return sendJSON(res, 200, { targets: db.customTargets || null });
    }

    // 16. Dynamic Custom Habits (User customizable keystone habits)
    if (pathname === '/api/habits/config') {
      if (req.method === 'POST') {
        const { habits } = await parseJSON(req);
        if (habits) {
          db.customHabits = habits;
          saveDB();
          return sendJSON(res, 200, { ok: true });
        }
      }
      return sendJSON(res, 200, { habits: db.customHabits || null });
    }

    // 17. Historical Analytics & Daily Performance Aggregation
    if (pathname === '/api/history') {
      // Aggregate stats across past 30 days
      const days = {};
      const tasks = db.tasks || {};
      for (const k of Object.keys(tasks)) {
        const parts = k.split(':');
        const dayKey = parts[0];
        if (!days[dayKey]) days[dayKey] = { doneTasks: 0, totalRevenue: 0 };
        days[dayKey].doneTasks++;
      }
      for (const m of (db.money || [])) {
        if (m.day_key) {
          if (!days[m.day_key]) days[m.day_key] = { doneTasks: 0, totalRevenue: 0 };
          const amt = m.curr === 'USD' ? m.amount * 3750 : m.amount;
          days[m.day_key].totalRevenue += amt;
        }
      }
      return sendJSON(res, 200, { days });
    }

    // 18. Strategic Goals
    if (pathname === '/api/goals') {
      if (req.method === 'POST') {
        const { goals } = await parseJSON(req);
        if (goals) {
          db.goals = goals;
          saveDB();
          return sendJSON(res, 200, { ok: true, goals: db.goals });
        }
      }
      return sendJSON(res, 200, { goals: db.goals || [] });
    }

    if (pathname.startsWith('/api/goals/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/goals/', '');
      if (db.goals) {
        db.goals = db.goals.filter(g => String(g.id) !== id);
        saveDB();
      }
      return sendJSON(res, 200, { ok: true });
    }

    // 19. Health & Bio-Deck
    if (pathname === '/api/health') {
      if (req.method === 'POST') {
        const { date, data } = await parseJSON(req);
        if (date) {
          if (!db.health) db.health = {};
          db.health[date] = Object.assign(db.health[date] || {}, data, { updated_at: Date.now() });
          saveDB();
          return sendJSON(res, 200, { ok: true, health: db.health[date] });
        }
      }
      const date = url.searchParams.get('date');
      return sendJSON(res, 200, {
        entry: (db.health && date) ? (db.health[date] || null) : null,
        all: db.health || {}
      });
    }

    // 20. Creator Studio Pipeline
    if (pathname === '/api/studio') {
      if (req.method === 'POST') {
        const { videos } = await parseJSON(req);
        if (videos) {
          db.videos = videos;
          saveDB();
          return sendJSON(res, 200, { ok: true, videos: db.videos });
        }
      }
      return sendJSON(res, 200, { videos: db.videos || [] });
    }

    if (pathname.startsWith('/api/studio/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/studio/', '');
      if (db.videos) {
        db.videos = db.videos.filter(v => String(v.id) !== id);
        saveDB();
      }
      return sendJSON(res, 200, { ok: true });
    }

    // 21. Multi-Part Series Tracker
    if (pathname === '/api/series') {
      if (req.method === 'POST') {
        const { series } = await parseJSON(req);
        if (series) { db.series = series; saveDB(); return sendJSON(res, 200, { ok: true, series: db.series }); }
      }
      return sendJSON(res, 200, { series: db.series || [] });
    }
    if (pathname.startsWith('/api/series/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/series/', '');
      if (db.series) { db.series = db.series.filter(s => String(s.id) !== id); saveDB(); }
      return sendJSON(res, 200, { ok: true });
    }

    // 22. Live Stream & Broadcast Command
    if (pathname === '/api/lives') {
      if (req.method === 'POST') {
        const { lives } = await parseJSON(req);
        if (lives) { db.liveStreams = lives; saveDB(); return sendJSON(res, 200, { ok: true, lives: db.liveStreams }); }
      }
      return sendJSON(res, 200, { lives: db.liveStreams || [] });
    }
    if (pathname.startsWith('/api/lives/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/lives/', '');
      if (db.liveStreams) { db.liveStreams = db.liveStreams.filter(l => String(l.id) !== id); saveDB(); }
      return sendJSON(res, 200, { ok: true });
    }

    // 23. Master Ideas Vault (Digital Notebook)
    if (pathname === '/api/vault') {
      if (req.method === 'POST') {
        const { vault } = await parseJSON(req);
        if (vault) { db.ideasVault = vault; saveDB(); return sendJSON(res, 200, { ok: true, vault: db.ideasVault }); }
      }
      return sendJSON(res, 200, { vault: db.ideasVault || [] });
    }
    if (pathname.startsWith('/api/vault/') && req.method === 'DELETE') {
      const id = pathname.replace('/api/vault/', '');
      if (db.ideasVault) { db.ideasVault = db.ideasVault.filter(v => String(v.id) !== id); saveDB(); }
      return sendJSON(res, 200, { ok: true });
    }

    // 24. AI Idea Discovery & Swipe Deck (TikTok & YouTube)
    if (pathname === '/api/discovery-deck') {
      if (!db.discoveryDeck || db.discoveryDeck.length === 0) {
        db.discoveryDeck = getInitialDeck();
        saveDB();
      }
      const platform = url.searchParams.get('platform');
      let items = db.discoveryDeck || [];
      if (platform && platform !== 'all') {
        items = items.filter(x => x.platform === platform);
      }
      const counts = {
        total: items.length,
        inbox: items.filter(x => !x.status || x.status === 'inbox').length,
        amazing: items.filter(x => x.status === 'amazing').length,
        maybe: items.filter(x => x.status === 'maybe').length,
        rejected: items.filter(x => x.status === 'rejected').length,
        inVault: items.filter(x => x.inVault).length
      };
      return sendJSON(res, 200, { deck: items, counts });
    }

    if (pathname === '/api/discovery-deck/vote' && req.method === 'POST') {
      const { id, vote } = await parseJSON(req);
      if (!db.discoveryDeck || db.discoveryDeck.length === 0) db.discoveryDeck = getInitialDeck();
      const item = db.discoveryDeck.find(x => String(x.id) === String(id));
      if (item) {
        item.status = vote; // 'amazing', 'maybe', 'rejected', 'inbox'
        item.voted_at = Date.now();
        saveDB();
        return sendJSON(res, 200, { ok: true, item });
      }
      return sendJSON(res, 404, { error: 'Item not found' });
    }

    if (pathname === '/api/discovery-deck/add-to-vault' && req.method === 'POST') {
      const { id, platform } = await parseJSON(req);
      if (!db.discoveryDeck || db.discoveryDeck.length === 0) db.discoveryDeck = getInitialDeck();
      const item = db.discoveryDeck.find(x => String(x.id) === String(id));
      if (!item) return sendJSON(res, 404, { error: 'Item not found' });
      
      item.inVault = true;
      if (!db.ideasVault) db.ideasVault = [];
      
      const targetPlat = item.platform || platform || 'tiktok';
      const exists = db.ideasVault.some(v => v.title.toLowerCase() === item.title.toLowerCase());
      let vaultItem = null;
      if (!exists) {
        vaultItem = {
          id: 'v_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          title: item.title,
          platform: targetPlat,
          format: targetPlat === 'youtube' ? 'Long-form Masterclass' : 'Short-form (30-60s)',
          hook: item.hook || '',
          notes: item.value || '',
          category: item.category || 'General Tech',
          priority: 'high',
          created_at: Date.now()
        };
        db.ideasVault.unshift(vaultItem);
        if (!db.mem) db.mem = {};
        if (!db.mem.ideasVault) db.mem.ideasVault = [];
        db.mem.ideasVault.unshift(vaultItem);
      }
      saveDB();
      return sendJSON(res, 200, { ok: true, inVault: true, vaultItem });
    }

    if (pathname === '/api/discovery-deck/add-to-pipeline' && req.method === 'POST') {
      const { id, stage } = await parseJSON(req);
      if (!db.discoveryDeck || db.discoveryDeck.length === 0) db.discoveryDeck = getInitialDeck();
      const item = db.discoveryDeck.find(x => String(x.id) === String(id));
      if (!item) return sendJSON(res, 404, { error: 'Item not found' });

      if (!db.videos) db.videos = [];
      const newVideo = {
        id: 'v_' + Date.now(),
        title: item.title,
        platform: item.platform || 'tiktok',
        stage: stage || 'ideas',
        hook: item.hook || '',
        notes: item.value || '',
        created_at: Date.now()
      };
      db.videos.unshift(newVideo);
      if (!db.mem) db.mem = {};
      if (!db.mem.videos) db.mem.videos = [];
      db.mem.videos.unshift(newVideo);
      item.inPipeline = true;
      saveDB();
      return sendJSON(res, 200, { ok: true, video: newVideo });
    }

    // VAPID & Push placeholder
    if (pathname === '/api/vapid-public-key') {
      return sendJSON(res, 200, { key: '' });
    }

    return sendJSON(res, 404, { error: 'Not found' });
  }

  // ── STATIC FILES ─────────────────────────────────────────────────────────
  let targetFile = path.join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname);
  serveStatic(req, res, targetFile);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n======================================================`);
  console.log(`⚡ Daily Command Deck running locally at:`);
  console.log(`👉 http://localhost:${PORT}`);
  console.log(`🔑 Default PIN: 123456`);
  console.log(`📁 Database saved at: ${DB_FILE}`);
  console.log(`======================================================\n`);
});
