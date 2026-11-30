/* Commander — Daily Command Deck  |  app.js
   All times in EAT (UTC+3 / Africa/Kampala)
   Data lives on the server; this file handles UI + sync.
*/
(function () {
  'use strict';

  // ── Helpers ──────────────────────────────────────────────────────────────
  const $ = s => document.querySelector(s);
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function weekKey(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dow = (x.getDay() + 6) % 7; // Mon=0
    x.setDate(x.getDate() - dow);
    return ymd(x);
  }
  function hm(m) {
    const h = Math.floor(m / 60) % 24, mi = m % 60, ap = h >= 12 ? 'PM' : 'AM';
    return ((h % 12) || 12) + ':' + pad(mi) + ' ' + ap;
  }
  function T(h, m) { return h * 60 + (m || 0); }
  function esc(s) { return String(s).replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // ── Toast ─────────────────────────────────────────────────────────────────
  function toast(msg, duration = 3000) {
    const wrap = $('#toastWrap');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    wrap.appendChild(el);
    requestAnimationFrame(() => { el.classList.add('show'); });
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 350);
    }, duration);
  }

  // ── Status bar ───────────────────────────────────────────────────────────
  function setStatus(state, label) {
    const dot = $('#syncDot'), lbl = $('#syncLabel');
    dot.className = 'dot' + (state === 'ok' ? '' : state === 'sync' ? ' sync' : ' off');
    lbl.textContent = label;
  }

  // ── API client ───────────────────────────────────────────────────────────
  let token = localStorage.getItem('cdr_token');

  async function api(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) opts.headers['Authorization'] = 'Bearer ' + token;
    if (body)  opts.body = JSON.stringify(body);
    const r = await fetch(path, opts);
    if (r.status === 401) { logout(); return null; }
    return r.json();
  }

  // ── Offline queue ────────────────────────────────────────────────────────
  let offlineQueue = JSON.parse(localStorage.getItem('cdr_queue') || '[]');
  function saveQueue() { localStorage.setItem('cdr_queue', JSON.stringify(offlineQueue)); }

  async function queuedApi(method, path, body) {
    if (navigator.onLine) {
      try {
        const r = await api(method, path, body);
        if (r && r.ok !== false) return r;
      } catch (e) { /* fall through to queue */ }
    }
    offlineQueue.push({ method, path, body, ts: Date.now() });
    saveQueue();
    setStatus('off', 'Offline — changes queued');
    return { ok: true, queued: true };
  }

  async function flushQueue() {
    if (!offlineQueue.length) return;
    const toSend = [...offlineQueue];
    offlineQueue = [];
    saveQueue();
    for (const req of toSend) {
      try { await api(req.method, req.path, req.body); }
      catch (e) { offlineQueue.push(req); saveQueue(); }
    }
    if (!offlineQueue.length) toast('✅ Offline changes synced');
  }

  window.addEventListener('online', () => { flushQueue(); syncFromServer(); });
  window.addEventListener('offline', () => setStatus('off', 'Offline'));

  // ── State (server-sourced) ───────────────────────────────────────────────
  let state = {
    done: {},     // 'YYYY-MM-DD:block_id' → true
    cnt: {},      // 'YYYY-MM-DD:target_id' → number
    money: [],    // [{id, day_key, source, amount, created_at}]
    top: {},      // 'YYYY-MM-DD' → [a, b, c]
    theme: localStorage.getItem('cdr_theme') || 'auto',
    ntf: false,
    vapidKey: '',
  };

  // ── Sync from server ─────────────────────────────────────────────────────
  async function syncFromServer() {
    if (!token) return;
    setStatus('sync', 'Syncing…');
    try {
      const data = await api('GET', '/api/sync');
      if (!data) return;

      state.done = {};
      (data.tasks || []).forEach(r => {
        if (r.done) state.done[r.day_key + ':' + r.block_id] = true;
      });

      state.cnt = {};
      (data.targets || []).forEach(r => {
        state.cnt[r.week_key + ':' + r.target_id] = r.count;
      });

      state.money = data.money || [];

      state.top = {};
      (data.top3 || []).forEach(r => {
        state.top[r.day_key] = [r.task_a || '', r.task_b || '', r.task_c || ''];
      });

      // Cache for offline use
      localStorage.setItem('cdr_cache', JSON.stringify({ done: state.done, cnt: state.cnt, money: state.money, top: state.top }));
      setStatus('ok', 'Synced');
      renderAll();
    } catch (e) {
      // Load from local cache if offline
      const cached = localStorage.getItem('cdr_cache');
      if (cached) {
        const c = JSON.parse(cached);
        state.done = c.done || {};
        state.cnt = c.cnt || {};
        state.money = c.money || [];
        state.top = c.top || {};
        renderAll();
      }
      setStatus('off', 'Offline — using cached data');
    }
  }

  // ── Schedule ─────────────────────────────────────────────────────────────
  function plan(dow) {
    const P = [];
    function add(id, s, e, t, d, c) { P.push({ id, s, e, t, d, c: !!c }); }

    if (dow === 0) { // Sunday
      add('off', T(6), T(21, 30), 'Day off', 'No work. Recover so the week stays aggressive.', false);
      return P;
    }
    if (dow === 6) { // Saturday
      add('wake',  T(6), T(8),     'Wake, move, eat',  'Slow start. Water, a walk, breakfast.', false);
      add('catch', T(8), T(12),    'Catch-up block',   'Finish anything you missed. Build your YouTube and Flixon buffer.', true);
      add('lunch', T(12), T(13),   'Lunch and rest',   'Away from the screen.', false);
      add('plan',  T(13), T(14),   'Plan next week',   'List YouTube topics, lessons and Rest TV shows to clip.', true);
      add('free',  T(14), T(21,30),'Free time',        'Enjoy it. You earned it.', false);
      return P;
    }
    // Weekdays
    add('wake',  T(5,30), T(6,15), 'Wake up and move',       'Water, then a 20–30 minute workout or walk.', true);
    add('top3',  T(6,15), T(6,30), 'Write your top 3',       'Three tasks that make today a win.', true);
    add('yt',    T(6,30), T(9,30), 'YouTube: your main money','Script, film, edit and post 1 video. Highest energy goes here.', true);
    add('bf',    T(9,30), T(10),   'Breakfast and a real break','Step away from the screen.', false);
    add('rtv',   T(10),   T(12),   'Rest TV: 10 clips',      'Cut 10 clips and schedule them for tomorrow on Facebook, Instagram, YouTube and TikTok.', true);
    add('lunch', T(12),   T(13),   'Lunch and rest',          'No phone scrolling for work.', false);
    add('flx',   T(13),   T(14,30),'Flixon: upload 4 movies','4 a day for 5 days makes 20 a week.', true);
    add('tt',    T(14,30),T(15,30),'TikTok: post 1 video',   'Repurpose a clip from today\'s YouTube video.', true);
    add('ai',    T(15,30),T(16,30),'AI premium lessons',     (dow === 2 || dow === 4) ? 'Create a new lesson today.' : 'Answer members and polish existing lessons.', true);
    let n = T(16, 30);
    if (dow === 1) { add('dm', n, n + 60, 'Destiny Matters batch', 'Find 4 online videos, cut the clips and schedule them across the week.', true); n += 60; }
    if (dow === 5) { add('money', n, n + 30, 'Money check', 'Add this week\'s earnings below.', true); n += 30; }
    add('shut', n, n + 30, 'Shutdown', 'Log your numbers and write tomorrow\'s list.', true);
    add('free', n + 30, T(21, 30), 'Free time', 'Work is over. Rest, family, hobbies.', false);
    return P;
  }

  const TG = [
    { id: 'flixon', n: 'Flixon movies',       t: 20 },
    { id: 'yt',     n: 'YouTube videos',       t: 5  },
    { id: 'tt',     n: 'TikTok videos',        t: 5  },
    { id: 'rtv',    n: 'Rest TV posts',        t: 50 },
    { id: 'dm',     n: 'Destiny Matters posts',t: 4  },
  ];
  const SRC = ['YouTube', 'AI lessons', 'Flixon', 'TikTok', 'Destiny Matters', 'Rest TV salary'];

  // Populate money source select
  function populateSel() {
    $('#mSel').innerHTML = SRC.map(x => `<option>${esc(x)}</option>`).join('');
  }

  // ── Render: Timeline ─────────────────────────────────────────────────────
  function renderTL(now) {
    const dow = now.getDay(), P = plan(dow), key = ymd(now), nm = now.getHours() * 60 + now.getMinutes();
    $('#dayName').textContent = DAYS[dow] + "'s plan";
    let html = '', tot = 0, dn = 0;
    P.forEach(b => {
      const done = !!state.done[key + ':' + b.id];
      const cur = nm >= b.s && nm < b.e, past = nm >= b.e;
      if (b.c) { tot++; if (done) dn++; }
      html += `<li class="row${cur ? ' now' : ''}${past ? ' past' : ''}${b.c ? '' : ' rest'}">
        <div class="tm">${hm(b.s)}</div>
        <div><div class="t">${esc(b.t)}${past && b.c && !done ? ' <span class="tag">not done</span>' : ''}</div><div class="d">${esc(b.d)}</div></div>
        ${b.c ? `<input class="chk" type="checkbox" data-id="${b.id}" aria-label="Mark ${esc(b.t)} done"${done ? ' checked' : ''}>` : '<span></span>'}
      </li>`;
    });
    $('#tl').innerHTML = html;
    const f = tot ? dn / tot : 0;
    $('#ringC').style.strokeDashoffset = 301.6 * (1 - f);
    $('#ringT').textContent = dn + '/' + tot;
    $('#streak').textContent = '🔥 ' + streak() + '-day streak';
  }

  // ── Render: Hero countdown ───────────────────────────────────────────────
  function renderHero(now) {
    const dow = now.getDay(), P = plan(dow), sec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    let cur = null, nxt = null;
    for (let i = 0; i < P.length; i++) {
      if (sec >= P[i].s * 60 && sec < P[i].e * 60) { cur = P[i]; nxt = P[i + 1] || null; break; }
    }
    function fmt(s) {
      s = Math.max(0, s);
      const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
      return (h ? h + 'h ' : '') + pad(m) + 'm ' + pad(x) + 's';
    }
    if (cur) {
      $('#hLab').textContent = 'Right now';
      $('#hTitle').textContent = cur.t;
      $('#hDet').textContent = cur.d;
      const left = cur.e * 60 - sec;
      $('#hCd').textContent = fmt(left) + ' left';
      $('#hBar').style.width = (100 * (sec - cur.s * 60) / ((cur.e - cur.s) * 60)) + '%';
      $('#hNext').textContent = nxt ? 'Next, ' + hm(nxt.s) + ': ' + nxt.t : 'Next: rest and a fresh start tomorrow';
    } else {
      const first = P[0];
      let target2, tag2;
      if (sec < first.s * 60) { target2 = first.s * 60 - sec; tag2 = first; }
      else { const tp = plan((dow + 1) % 7)[0]; target2 = 86400 - sec + tp.s * 60; tag2 = tp; }
      $('#hLab').textContent = 'Rest mode';
      $('#hTitle').textContent = 'Sleep and recover';
      $('#hDet').textContent = 'Your next block is ' + tag2.t + ' at ' + hm(tag2.s) + '.';
      $('#hCd').textContent = fmt(target2) + ' until it starts';
      $('#hBar').style.width = '0%';
      $('#hNext').textContent = '';
    }
  }

  // ── Render: Weekly targets ───────────────────────────────────────────────
  function renderTargets(now) {
    const wk = weekKey(now), dow = now.getDay(), wd = (dow === 0 || dow === 6) ? 5 : dow;
    $('#wkSub').textContent = 'Week of ' + wk + '. Dark marker = where you should be by today.';
    let h = '';
    TG.forEach(g => {
      const v = state.cnt[wk + ':' + g.id] || 0;
      const exp = Math.round(g.t * wd / 5), diff = v - exp, pct = Math.min(100, 100 * v / g.t);
      const st = diff >= 0
        ? `<span class="stat ok">${diff > 0 ? diff + ' ahead' : 'On pace'}</span>`
        : `<span class="stat bad">${-diff} behind</span>`;
      h += `<div class="tgt">
        <div class="top"><span class="nm">${esc(g.n)}</span>${st}</div>
        <div class="track"><i style="width:${pct}%"></i><u style="left:calc(${100 * exp / g.t}% - 1px)"></u></div>
        <div class="ctl">
          <button data-g="${g.id}" data-d="-1" aria-label="Remove one ${esc(g.n)}">−</button>
          <span class="cnt">${v} / ${g.t}</span>
          <button data-g="${g.id}" data-d="1" aria-label="Add one ${esc(g.n)}">+</button>
        </div>
      </div>`;
    });
    $('#tgts').innerHTML = h;
  }

  // ── Render: Money ─────────────────────────────────────────────────────────
  let period = 'week';
  function inPeriod(e, now) {
    if (period === 'all') return true;
    if (period === 'month') return e.day_key.slice(0, 7) === ymd(now).slice(0, 7);
    return weekKey(new Date(e.day_key + 'T00:00:00')) === weekKey(now);
  }
  function money(n) { return '$' + Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }

  function renderMoney(now) {
    const rows = state.money.filter(e => inPeriod(e, now));
    const by = {}, tot_arr = [];
    SRC.forEach(s => { by[s] = 0; });
    rows.forEach(e => { by[e.source] = (by[e.source] || 0) + e.amount; tot_arr.push(e.amount); });
    const tot = tot_arr.reduce((a, b) => a + b, 0);
    $('#mTot').textContent = money(tot);
    const mx = Math.max(...SRC.map(s => by[s]), 1);
    $('#mSrc').innerHTML = SRC.map(s =>
      `<div class="src"><span>${esc(s)}</span><div class="track"><i style="width:${100 * by[s] / mx}%"></i></div><span>${money(by[s])}</span></div>`
    ).join('');
    const last = [...state.money].sort((a, b) => b.created_at - a.created_at).slice(0, 5);
    $('#mLog').innerHTML = last.length
      ? last.map(e => `<li><span>${esc(e.day_key)} · ${esc(e.source)} · ${money(e.amount)}</span><button data-del="${e.id}" aria-label="Delete">✕</button></li>`).join('')
      : '<li class="empty">No earnings yet. Add your first one above.</li>';
  }

  // ── Render: Top 3 ────────────────────────────────────────────────────────
  function fillTop() {
    const today = ymd(new Date()), arr = state.top[today] || ['', '', ''];
    ['a', 'b', 'c'].forEach((k, i) => { $('#t3' + k).value = arr[i] || ''; });
  }

  // ── Streak ───────────────────────────────────────────────────────────────
  function streak() {
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const P = plan(d.getDay()).filter(b => b.c);
      if (!P.length) continue;
      const dk = ymd(d);
      const dn = P.filter(b => state.done[dk + ':' + b.id]).length;
      const ok = dn >= Math.ceil(P.length * 0.8);
      if (ok) n++;
      else if (i === 0) continue;
      else break;
    }
    return n;
  }

  // ── Render all ───────────────────────────────────────────────────────────
  function renderAll() {
    const n = new Date();
    renderTL(n); renderHero(n); renderTargets(n); renderMoney(n); fillTop();
  }

  // ── Clock tick ───────────────────────────────────────────────────────────
  function tick() {
    const n = new Date(), h = n.getHours();
    $('#clock').textContent = ((h % 12) || 12) + ':' + pad(n.getMinutes()) + ':' + pad(n.getSeconds()) + ' ' + (h >= 12 ? 'PM' : 'AM');
    $('#greet').textContent = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    $('#date').textContent = n.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    renderHero(n);
    if (n.getSeconds() === 0 || tick.first) { renderTL(n); tick.first = false; }
  }
  tick.first = true;

  // ── Theme ─────────────────────────────────────────────────────────────────
  function applyTheme() {
    const t = state.theme;
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    $('#thm').textContent = 'Theme: ' + t;
    localStorage.setItem('cdr_theme', t);
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  PIN AUTH FLOW
  // ══════════════════════════════════════════════════════════════════════════
  let pinBuffer = '';
  let isSetup = false;
  let setupStep = 0;
  let firstPin = '';

  async function checkServerStatus() {
    try {
      const r = await fetch('/api/status');
      const data = await r.json();
      return data;
    } catch (e) {
      return { pinSet: true }; // assume set if offline
    }
  }

  function updateDots(len, error) {
    for (let i = 0; i < 6; i++) {
      const d = document.getElementById('dot' + i);
      d.className = 'pin-dot' + (i < len ? (error ? ' error' : ' filled') : '');
    }
  }

  function shakePin() {
    updateDots(6, true);
    setTimeout(() => { pinBuffer = ''; updateDots(0, false); $('#pinStatus').textContent = ''; }, 600);
  }

  async function submitPin() {
    const pin = pinBuffer;
    pinBuffer = '';
    updateDots(0, false);

    if (isSetup) {
      if (setupStep === 0) {
        firstPin = pin;
        setupStep = 1;
        $('#authTitle').textContent = 'Confirm PIN';
        $('#authSub').textContent = 'Enter your PIN again to confirm';
        $('#pinStatus').textContent = '';
        return;
      } else {
        if (pin !== firstPin) {
          $('#pinStatus').textContent = 'PINs don\'t match — try again';
          setupStep = 0; firstPin = '';
          $('#authTitle').textContent = 'Set your PIN';
          $('#authSub').textContent = 'Choose a 6-digit PIN';
          shakePin(); return;
        }
        // Setup
        const r = await api('POST', '/api/auth/setup', { pin });
        if (r && r.token) {
          token = r.token;
          localStorage.setItem('cdr_token', token);
          if (r.vapidPublicKey) state.vapidKey = r.vapidPublicKey;
          showApp(); return;
        }
        $('#pinStatus').textContent = 'Setup failed — please refresh';
        shakePin(); return;
      }
    }

    // Login
    const r = await api('POST', '/api/auth/login', { pin });
    if (r && r.token) {
      token = r.token;
      localStorage.setItem('cdr_token', token);
      if (r.vapidPublicKey) state.vapidKey = r.vapidPublicKey;
      showApp();
    } else {
      $('#pinStatus').textContent = r ? (r.error || 'Incorrect PIN') : 'Network error';
      shakePin();
    }
  }

  function onPinKey(k) {
    if (k === 'clear') {
      pinBuffer = '';
      updateDots(0, false);
      const h = document.getElementById('hiddenPin'); if (h) h.value = '';
      return;
    }
    if (k === 'del') {
      if (pinBuffer.length) pinBuffer = pinBuffer.slice(0, -1);
      updateDots(pinBuffer.length, false);
      const h = document.getElementById('hiddenPin'); if (h) h.value = pinBuffer;
      return;
    }
    if (pinBuffer.length >= 6) return;
    pinBuffer += k;
    updateDots(pinBuffer.length, false);
    const h = document.getElementById('hiddenPin'); if (h) h.value = pinBuffer;
    if (pinBuffer.length === 6) setTimeout(submitPin, 120);
  }
  window.onPinKey = onPinKey;

  const hPin = document.getElementById('hiddenPin');
  if (hPin) {
    hPin.addEventListener('input', () => {
      const val = hPin.value.replace(/\D/g, '');
      pinBuffer = val.slice(0, 6);
      updateDots(pinBuffer.length, false);
      if (pinBuffer.length === 6) setTimeout(submitPin, 120);
    });
  }

  // Physical keyboard PIN entry
  document.addEventListener('keydown', e => {
    if ($('#authScreen').hasAttribute('hidden')) return;
    if (/^\d$/.test(e.key)) onPinKey(e.key);
    if (e.key === 'Backspace') onPinKey('del');
    if (e.key === 'Escape') onPinKey('clear');
  });

  $('#pinPad').addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (btn) onPinKey(btn.dataset.k);
  });

  async function initAuth() {
    const status = await checkServerStatus();
    if (!status.pinSet) {
      isSetup = true;
      $('#authTitle').textContent = 'Set your PIN';
      $('#authSub').textContent = 'Choose a 6-digit PIN to protect Commander';
    }

    if (token) {
      // Validate existing token quickly
      try {
        const r = await api('GET', '/api/sync');
        if (r) { showApp(); return; }
      } catch (e) { /* token invalid */ }
    }

    // Show auth screen
    $('#authScreen').removeAttribute('hidden');
  }

  function showApp() {
    $('#authScreen').setAttribute('hidden', '');
    $('#app').removeAttribute('hidden');
    populateSel();
    applyTheme();
    syncFromServer();
    setInterval(tick, 1000);
    setInterval(() => { const n = new Date(); if (n.getSeconds() === 0) renderTargets(n); }, 1000);
    setInterval(flushQueue, 30000);
    tick();
    registerSW();
  }

  function logout() {
    token = null;
    localStorage.removeItem('cdr_token');
    $('#app').setAttribute('hidden', '');
    pinBuffer = '';
    $('#authScreen').removeAttribute('hidden');
    updateDots(0, false);
    setStatus('off', 'Locked');
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  EVENT LISTENERS
  // ══════════════════════════════════════════════════════════════════════════

  // Timeline checkboxes
  $('#tl').addEventListener('change', async e => {
    const t = e.target; if (!t.dataset.id) return;
    const day_key = ymd(new Date()), block_id = t.dataset.id, done = t.checked;
    if (done) state.done[day_key + ':' + block_id] = true;
    else delete state.done[day_key + ':' + block_id];
    renderTL(new Date());
    await queuedApi('POST', '/api/tasks', { day_key, block_id, done });
  });

  // Weekly targets +/−
  $('#tgts').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !b.dataset.g) return;
    const g = TG.find(x => x.id === b.dataset.g);
    const wk = weekKey(new Date()), k = wk + ':' + g.id;
    state.cnt[k] = Math.max(0, Math.min(g.t * 2, (state.cnt[k] || 0) + Number(b.dataset.d)));
    renderTargets(new Date());
    await queuedApi('POST', '/api/targets', { week_key: wk, target_id: g.id, count: state.cnt[k] });
  });

  // Money period chips
  document.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
    period = c.dataset.p;
    document.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === c));
    renderMoney(new Date());
  }));

  // Money add
  $('#mAdd').addEventListener('click', async () => {
    const a = parseFloat($('#mAmt').value);
    if (!(a > 0)) { $('#mAmt').focus(); return; }
    const entry = { day_key: ymd(new Date()), source: $('#mSel').value, amount: a, created_at: Date.now() };
    const r = await queuedApi('POST', '/api/money', entry);
    entry.id = r && r.id ? r.id : Date.now();
    state.money.unshift(entry);
    $('#mAmt').value = '';
    renderMoney(new Date());
  });

  // Money delete
  $('#mLog').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !b.dataset.del) return;
    state.money = state.money.filter(x => String(x.id) !== b.dataset.del);
    renderMoney(new Date());
    await queuedApi('DELETE', '/api/money/' + b.dataset.del);
  });

  // Top 3 inputs
  let top3Timer;
  ['a', 'b', 'c'].forEach((k, i) => {
    $('#t3' + k).addEventListener('input', function () {
      const today = ymd(new Date()), arr = state.top[today] || ['', '', ''];
      arr[i] = this.value;
      state.top[today] = arr;
      clearTimeout(top3Timer);
      top3Timer = setTimeout(() => {
        queuedApi('POST', '/api/top3', { day_key: today, task_a: arr[0], task_b: arr[1], task_c: arr[2] });
      }, 800);
    });
  });

  // Theme toggle
  $('#thm').addEventListener('click', () => {
    state.theme = state.theme === 'auto' ? 'light' : state.theme === 'light' ? 'dark' : 'auto';
    applyTheme();
  });

  // Lock button
  $('#lockBtn').addEventListener('click', logout);

  // Change PIN button
  $('#chPinBtn').addEventListener('click', async () => {
    const cur = prompt('Enter your current 6-digit PIN:');
    if (!cur) return;
    const np1 = prompt('Enter your NEW 6-digit PIN:');
    if (!np1 || !/^\d{6}$/.test(np1)) { alert('New PIN must be exactly 6 digits.'); return; }
    const np2 = prompt('Confirm your NEW 6-digit PIN:');
    if (np1 !== np2) { alert('PINs did not match.'); return; }

    const res = await api('POST', '/api/auth/change-pin', { currentPin: cur, newPin: np1 });
    if (res && res.ok) {
      toast('✅ PIN updated successfully!');
    } else {
      alert(res && res.error ? res.error : 'Failed to update PIN. Current PIN may be incorrect.');
    }
  });

  // Notifications toggle
  $('#ntf').addEventListener('click', async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      toast('Push notifications not supported in this browser'); return;
    }
    if (state.ntf) {
      // Unsubscribe
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await sub.unsubscribe();
        await queuedApi('DELETE', '/api/push/unsubscribe', { endpoint: sub.endpoint });
      }
      state.ntf = false;
      $('#ntf').textContent = 'Notifications: off';
      toast('Notifications disabled');
      return;
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Permission denied'); return; }

    if (!state.vapidKey) {
      // Fetch it
      const vr = await api('GET', '/api/vapid-public-key');
      if (vr && vr.key) state.vapidKey = vr.key;
    }

    if (!state.vapidKey) {
      // Fallback: basic browser notifications only (no push)
      state.ntf = true;
      $('#ntf').textContent = 'Notifications: on';
      toast('✅ Browser alerts enabled (push not configured on server)');
      return;
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(state.vapidKey),
      });
      await queuedApi('POST', '/api/push/subscribe', {
        subscription: sub.toJSON(),
        device_name: navigator.userAgent.includes('Mobile') ? 'Phone' : 'Laptop',
      });
      state.ntf = true;
      $('#ntf').textContent = 'Notifications: on';
      $('#testPush').removeAttribute('hidden');
      toast('✅ Push notifications enabled!');
    } catch (e) {
      toast('Could not enable push: ' + e.message);
    }
  });

  // Test push
  $('#testPush').addEventListener('click', async () => {
    await api('POST', '/api/push/test');
    toast('Test push sent!');
  });

  // ── Service Worker ────────────────────────────────────────────────────────
  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' })
        .then(() => console.log('[SW] Registered'))
        .catch(e => console.error('[SW] Registration failed:', e));
    }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
  }

  // ── Boot ──────────────────────────────────────────────────────────────────
  applyTheme();
  initAuth();

})();
