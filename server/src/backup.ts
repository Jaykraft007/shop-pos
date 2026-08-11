import 'dotenv/config';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

export const BACKUP_DIR = path.resolve(__dirname, '..', process.env.BACKUP_DIR ?? '../backups');
const KEEP_LAST = 30; // rotate: keep the newest N dump files
const PG_DUMP_PATH = process.env.PGDUMP_PATH ?? 'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe';
// pg_restore ships in the same bin folder as pg_dump on every install we've seen.
export const PG_RESTORE_PATH = process.env.PGRESTORE_PATH ?? PG_DUMP_PATH.replace(/pg_dump(\.exe)?$/i, 'pg_restore$1');

function parseDatabaseUrl(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: u.port || '5432',
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: u.pathname.replace(/^\//, ''),
  };
}

/** Connection details safe to show an admin on screen — no password. */
export function getConnectionInfo() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  const { password: _password, ...rest } = parseDatabaseUrl(dbUrl);
  return rest;
}

export function runBackup(): Promise<string> {
  return new Promise((resolve, reject) => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) return reject(new Error('DATABASE_URL is not set'));
    const conn = parseDatabaseUrl(dbUrl);

    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outFile = path.join(BACKUP_DIR, `shop_pos_${stamp}.dump`);

    const args = [
      '-h', conn.host,
      '-p', conn.port,
      '-U', conn.user,
      '-Fc', // custom compressed format, restore with pg_restore
      '-f', outFile,
      conn.database,
    ];

    const child = spawn(PG_DUMP_PATH, args, {
      env: { ...process.env, PGPASSWORD: conn.password },
    });

    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d.toString()));

    child.on('error', (err) => reject(new Error(`Failed to launch pg_dump: ${err.message}`)));
    child.on('close', (code) => {
      if (code === 0) {
        rotateBackups();
        resolve(outFile);
      } else {
        reject(new Error(`pg_dump exited with code ${code}: ${stderr}`));
      }
    });
  });
}

function rotateBackups() {
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.dump'))
    .map((f) => ({ name: f, time: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
    .sort((a, b) => b.time - a.time);

  for (const f of files.slice(KEEP_LAST)) {
    fs.unlinkSync(path.join(BACKUP_DIR, f.name));
  }
}

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.dump'))
    .map((f) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, f));
      return { name: f, sizeBytes: stat.size, createdAt: stat.mtime };
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

if (require.main === module) {
  runBackup()
    .then((file) => {
      console.log(`Backup written to ${file}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Backup failed:', err.message);
      process.exit(1);
    });
}
