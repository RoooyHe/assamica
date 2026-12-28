import type { DatabaseSync } from 'node:sqlite'

/** Authentication tables live in the same SQLite store as orders and catalog data. */
export function initAuth(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer','admin')),
      wechatOpenId TEXT UNIQUE,
      created INTEGER NOT NULL,
      lastLogin INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS authCodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      codeHash TEXT NOT NULL,
      expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS authCodesEmail ON authCodes(email, created);
    CREATE TABLE IF NOT EXISTS sessions (
      tokenHash TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessionsExpiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS userPlans (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created INTEGER NOT NULL,
      updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS userPlansByUser ON userPlans(userId,updated);
  `)
}
