'use strict';
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'commander.db'));

function initDB() {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS pin (
      id      INTEGER PRIMARY KEY CHECK (id = 1),
      hash    TEXT    NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_completions (
      day_key  TEXT NOT NULL,
      block_id TEXT NOT NULL,
      done     INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (day_key, block_id)
    );

    CREATE TABLE IF NOT EXISTS weekly_counts (
      week_key  TEXT NOT NULL,
      target_id TEXT NOT NULL,
      count     INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (week_key, target_id)
    );

    CREATE TABLE IF NOT EXISTS money_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      day_key    TEXT    NOT NULL,
      source     TEXT    NOT NULL,
      amount     REAL    NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS top3 (
      day_key TEXT PRIMARY KEY,
      task_a  TEXT NOT NULL DEFAULT '',
      task_b  TEXT NOT NULL DEFAULT '',
      task_c  TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint     TEXT PRIMARY KEY,
      subscription TEXT NOT NULL,
      device_name  TEXT NOT NULL DEFAULT 'Unknown',
      created_at   INTEGER NOT NULL
    );
  `);
  console.log('[DB] Commander database ready at', path.join(DATA_DIR, 'commander.db'));
}

module.exports = { db, initDB };
