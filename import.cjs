const Database = require('better-sqlite3');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Toggl export only has project IDs. Rename these to real project names.
const PROJECTS = { 5206072: 'Project 5206072' };

const file = process.argv[2];
const dbPath = path.join(os.homedir(), 'Library/Application Support/mini-toggl/mini-toggl.db');
const rows = JSON.parse(fs.readFileSync(file, 'utf8'));

const db = new Database(dbPath);
db.exec(`CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL DEFAULT '',
  project TEXT NOT NULL DEFAULT '',
  start_time INTEGER NOT NULL,
  end_time INTEGER,
  billable INTEGER NOT NULL DEFAULT 0
)`);

const exists = db.prepare('SELECT 1 FROM entries WHERE start_time = ? AND end_time IS ? AND name = ?');
const insert = db.prepare('INSERT INTO entries (name, project, start_time, end_time, billable) VALUES (?, ?, ?, ?, ?)');

let added = 0, skipped = 0;
db.transaction(() => {
  for (const r of rows) {
    const start = new Date(r.start).getTime();            // no timezone in the export, read as local time
    const end = r.stop ? new Date(r.stop).getTime() : null;
    const name = r.description ?? '';
    const project = r.project_id ? (PROJECTS[r.project_id] ?? `Project ${r.project_id}`) : '';
    if (exists.get(start, end, name)) { skipped++; continue; }
    insert.run(name, project, start, end, r.billable ? 1 : 0);
    added++;
  }
})();
console.log(`Imported ${added}, skipped ${skipped} duplicates`);
