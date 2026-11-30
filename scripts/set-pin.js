'use strict';
const path = require('path');
const bcrypt = require('bcryptjs');
const { db, initDB } = require('../db');

initDB();

const pin = process.argv[2] || '123456';

if (!/^\d{6}$/.test(pin)) {
  console.error('Error: PIN must be exactly 6 digits (e.g., 123456)');
  process.exit(1);
}

const hash = bcrypt.hashSync(String(pin), 12);
db.prepare('INSERT OR REPLACE INTO pin (id, hash, created_at) VALUES (1, ?, ?)').run(hash, Date.now());

console.log(`\n✅ Success: Commander PIN has been set to: ${pin}`);
console.log(`You can now log in at https://cmd.flixon.net using PIN: ${pin}\n`);
