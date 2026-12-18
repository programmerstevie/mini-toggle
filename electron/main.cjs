const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const Database = require('better-sqlite3');

let db;

function initDb() {
    db = new Database(path.join(app.getPath('userData'), 'mini-toggl.db'));
    db.pragma('journal_mode = WAL');
    db.exec(`
    CREATE TABLE IF NOT EXISTS entries (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL DEFAULT '',
      project    TEXT NOT NULL DEFAULT '',
      start_time INTEGER NOT NULL,
      end_time   INTEGER,
      billable   INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_entries_start ON entries(start_time);
  `);
}

ipcMain.handle('entries:list', (_e, f = {}) => {
    const where = [];
    const params = [];
    if (f.from != null) { where.push('start_time >= ?'); params.push(f.from); }
    if (f.to != null) { where.push('start_time <= ?'); params.push(f.to); }
    if (f.billable) where.push('billable = 1');
    if (f.projects && f.projects.length) {
        where.push(`project IN (${f.projects.map(() => '?').join(',')})`);
        params.push(...f.projects);
    }
    const sql = `
    SELECT * FROM entries
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY start_time DESC, end_time DESC, id DESC`;
    return db.prepare(sql).all(...params);
});

ipcMain.handle('entries:running', () =>
    db.prepare('SELECT * FROM entries WHERE end_time IS NULL ORDER BY id DESC LIMIT 1').get() || null
);

ipcMain.handle('entries:start', () => {
    const existing = db.prepare('SELECT * FROM entries WHERE end_time IS NULL LIMIT 1').get();
    if (existing) return existing;
    const info = db.prepare('INSERT INTO entries (start_time) VALUES (?)').run(Date.now());
    return db.prepare('SELECT * FROM entries WHERE id = ?').get(info.lastInsertRowid);
});

ipcMain.handle('entries:stop', () => {
    db.prepare('UPDATE entries SET end_time = ? WHERE end_time IS NULL').run(Date.now());
});

ipcMain.handle('entries:update', (_e, id, fields) => {
    const cur = db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
    if (!cur) return false;
    const start = Number.isFinite(fields.start_time) ? fields.start_time : cur.start_time;
    const end = cur.end_time === null ? null : (Number.isFinite(fields.end_time) ? fields.end_time : cur.end_time);
    if (end !== null && end < start) return false;      // end before start: rejected
    if (end === null && start > Date.now()) return false; // running entry can't start in the future
    db.prepare('UPDATE entries SET name = ?, project = ?, billable = ?, start_time = ?, end_time = ? WHERE id = ?')
        .run(
            String(fields.name ?? cur.name).trim(),
            String(fields.project ?? cur.project).trim(),
            (fields.billable ?? cur.billable) ? 1 : 0,
            start,
            end,
            id
        );
    return true;
});

ipcMain.handle('entries:delete', (_e, id) => {
    db.prepare('DELETE FROM entries WHERE id = ?').run(id);
});

ipcMain.handle('projects:list', () =>
    db.prepare("SELECT DISTINCT project FROM entries WHERE project != '' ORDER BY project").all().map((r) => r.project)
);

ipcMain.handle('projects:rename', (_e, from, to) => {
    db.prepare('UPDATE entries SET project = ? WHERE project = ?').run(String(to).trim(), from);
});

function createWindow() {
    const win = new BrowserWindow({
        width: 1000,
        height: 760,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    if (process.env.VITE_DEV) win.loadURL('http://localhost:5173');
    else win.loadFile(path.join(__dirname, '../dist/index.html'));
}

app.whenReady().then(() => {
    initDb();
    createWindow();
});

app.on('window-all-closed', () => app.quit());
