import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID, randomBytes } from 'node:crypto'
import { letter, purchaseSchema, quote } from '../lib/catalog.ts'
import { current, initCatalog } from './catalog.ts'
import { renderProofs } from './proofs.ts'

export function openStore(dir = process.env.ASSAMICA_DATA_DIR || join(process.cwd(), 'data')) {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'assamica.sqlite'))
  db.exec(`
    PRAGMA busy_timeout=4000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, intent TEXT UNIQUE, snapshot TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS buyerAccess(
      id TEXT PRIMARY KEY REFERENCES orders(id), code TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS originals(
      id TEXT NOT NULL REFERENCES orders(id), slot TEXT NOT NULL, version INTEGER NOT NULL,
      ext TEXT NOT NULL, width INTEGER NOT NULL,height INTEGER NOT NULL,updated INTEGER NOT NULL,
      content BLOB NOT NULL, PRIMARY KEY(id,slot)
    );
    CREATE TABLE IF NOT EXISTS mail (
      id TEXT PRIMARY KEY REFERENCES orders(id), recipient TEXT, body TEXT NOT NULL,
      status TEXT NOT NULL, attempts INTEGER DEFAULT 0, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reviews(
id TEXT NOT NULL REFERENCES orders(id),seq INTEGER NOT NULL,sample TEXT NOT NULL,decision TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,
recipient TEXT,status TEXT NOT NULL,attempts INTEGER DEFAULT 0,updated INTEGER NOT NULL,PRIMARY KEY(id,seq));
    CREATE TABLE IF NOT EXISTS followup (
      id TEXT NOT NULL REFERENCES orders(id), revision INTEGER NOT NULL,
      state TEXT NOT NULL, memo TEXT NOT NULL, updated INTEGER NOT NULL,
      PRIMARY KEY(id,revision)
    );
    CREATE TABLE IF NOT EXISTS extraProofs (id TEXT PRIMARY KEY REFERENCES orders(id),secondArt BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS proofs (
      id TEXT PRIMARY KEY REFERENCES orders(id), innerArt BLOB NOT NULL, boxArt BLOB
    );
  `)
  initCatalog(db)
  return db
}

export function mailEnabled() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.MAIL_FROM &&
    process.env.FACTORY_EMAIL &&
    process.env.ASSAMICA_MAIL === 'smtp',
  )
}

function access(db: DatabaseSync, id: string) {
  db.prepare('INSERT OR IGNORE INTO buyerAccess VALUES(?,?)').run(id, randomBytes(16).toString('hex'))
  return String(db.prepare('SELECT code FROM buyerAccess WHERE id=?').get(id)!.code)
}
export function place(db: DatabaseSync, input: unknown) {
  const parsed = purchaseSchema.safeParse(input)
  if (!parsed.success) return { error: '请检查茶品、文字、数量与联系方式。', code: 422 }
  const { config, contact, key, expectedFen } = parsed.data
  db.exec('BEGIN IMMEDIATE')
  try {
    const old = db
      .prepare('SELECT id,snapshot,status FROM orders JOIN mail USING(id) WHERE intent=?')
      .get(key)
    if (old) {
      const saved = JSON.parse(String(old.snapshot))
      if (JSON.stringify(saved.request) !== JSON.stringify(parsed.data)) {
        db.exec('ROLLBACK')
        return { error: '本次提交内容有变，请重新确认。', code: 409 }
      }
      const tracking = access(db, String(old.id))
      db.exec('COMMIT')
      return { tracking, id: old.id, status: old.status, code: 200 }
    }
    const book = current(db)
    if (
      ![config.lot, config.second].every((id) => !id || book.lots.some((l) => l.id === id && l.enabled))
    ) {
      db.exec('ROLLBACK')
      return { error: '所选批次已下架，请重新选茶。', code: 409 }
    }
    const estimate = quote(config, book)
    if (parsed.data.edition !== book.edition || expectedFen !== estimate.total) {
      db.exec('ROLLBACK')
      return { error: '报价已更新，请刷新后重新核对。', code: 409 }
    }
    const id = 'AS-' + randomUUID().slice(0, 8).toUpperCase() + '-' + randomUUID().slice(0, 4).toUpperCase()
    const state = mailEnabled() ? 'pending' : 'preview'
    const proofs = renderProofs(config, estimate.lot, estimate.second)
    const now = Date.now()
    db.prepare('INSERT INTO orders VALUES(?,?,?,?)').run(
      id,
      key,
      JSON.stringify({ request: parsed.data, estimate }),
      now,
    )
    db.prepare('INSERT INTO proofs VALUES(?,?,?)').run(id, proofs.inner, proofs.box)
    if (proofs.second) db.prepare('INSERT INTO extraProofs VALUES(?,?)').run(id, proofs.second)
    db.prepare('INSERT INTO mail(id,recipient,body,status,updated) VALUES(?,?,?,?,?)').run(
      id,
      state === 'pending' ? process.env.FACTORY_EMAIL! : null,
      letter(config, contact, book),
      state,
      now,
    )
    const tracking = access(db, id)
    db.exec('COMMIT')
    return { tracking, id, status: state, code: 201 }
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
