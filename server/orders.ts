import { DatabaseSync } from 'node:sqlite'
import { initBilling } from './billingSchema.ts'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID, randomBytes } from 'node:crypto'
import { enterpriseSheet, letter, purchaseSchema, quote } from '../lib/catalog.ts'
import { current, initCatalog } from './catalog.ts'
import { renderProofs } from './proofs.ts'
import { readSupply, schedule } from './supply.ts'
import { deliverySummary } from '../lib/supply.ts'
import { initAuth } from './authSchema.ts'
import { initCrm, linkOrder } from './crm.ts'

export function openStore(dir = process.env.ASSAMICA_DATA_DIR || join(process.cwd(), 'data')) {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(join(dir, 'assamica.sqlite'))
  db.exec(`
    PRAGMA busy_timeout=4000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS supply(id INTEGER PRIMARY KEY, settings TEXT NOT NULL, revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS advisorSettings (
      id INTEGER PRIMARY KEY CHECK(id=1), url TEXT NOT NULL, model TEXT NOT NULL,
      secret TEXT NOT NULL, enabled INTEGER NOT NULL, revision INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, intent TEXT UNIQUE, snapshot TEXT NOT NULL,
      created INTEGER NOT NULL, userId TEXT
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
    CREATE TABLE IF NOT EXISTS tastingRounds (
      id TEXT NOT NULL REFERENCES orders(id), round INTEGER NOT NULL, samples TEXT NOT NULL,
      expires INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0, report TEXT,
      selection INTEGER, supplement TEXT, synced INTEGER, PRIMARY KEY(id,round)
    );
    CREATE TABLE IF NOT EXISTS tastingInvites (
      id TEXT NOT NULL, round INTEGER NOT NULL, role TEXT NOT NULL, token TEXT UNIQUE NOT NULL,
      ballot TEXT, PRIMARY KEY(id,round,role), FOREIGN KEY(id,round) REFERENCES tastingRounds(id,round)
    );
    CREATE TABLE IF NOT EXISTS inquiryPlans (
      id TEXT NOT NULL, revision INTEGER NOT NULL, plan TEXT NOT NULL,
      PRIMARY KEY(id,revision), FOREIGN KEY(id,revision) REFERENCES followup(id,revision)
    );
    CREATE TABLE IF NOT EXISTS reservations (
      id TEXT NOT NULL REFERENCES orders(id), revision INTEGER NOT NULL,
      plan TEXT NOT NULL, released INTEGER,
      PRIMARY KEY(id,revision)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS reserved_order ON reservations(id) WHERE released IS NULL;
    CREATE TABLE IF NOT EXISTS materialMoves (
      id TEXT NOT NULL REFERENCES orders(id), revision INTEGER NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('损耗','补领')), material TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity>0), note TEXT NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY(id,revision)
    );
    CREATE TABLE IF NOT EXISTS costDefaults (id INTEGER PRIMARY KEY, rates TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS costSheets (
      id TEXT NOT NULL REFERENCES orders(id), revision INTEGER NOT NULL, sheet TEXT NOT NULL,
      PRIMARY KEY(id,revision)
    );
    CREATE TABLE IF NOT EXISTS earnings (id TEXT PRIMARY KEY REFERENCES orders(id), result TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS productionMoves (
      id TEXT NOT NULL REFERENCES orders(id), revision INTEGER NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('领料','完工','退料')),
      quantity INTEGER NOT NULL CHECK(quantity>0), stock TEXT NOT NULL,
      note TEXT NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY(id,revision)
    );
    CREATE VIEW IF NOT EXISTS productionTotals AS
      SELECT id, sum(CASE action WHEN '领料' THEN quantity WHEN '退料' THEN -quantity ELSE 0 END) AS issued,
        sum(CASE action WHEN '完工' THEN quantity ELSE 0 END) AS completed
      FROM productionMoves GROUP BY id;
    CREATE TABLE IF NOT EXISTS shipments (
      id TEXT NOT NULL REFERENCES orders(id), seq INTEGER NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
      carrier TEXT NOT NULL COLLATE NOCASE, waybill TEXT NOT NULL COLLATE NOCASE,
      sent INTEGER NOT NULL, received INTEGER, PRIMARY KEY(id,seq), UNIQUE(carrier,waybill)
    );
    CREATE TABLE IF NOT EXISTS shipmentEvents (
      event INTEGER PRIMARY KEY, id TEXT NOT NULL, seq INTEGER NOT NULL,
      stage TEXT NOT NULL, description TEXT NOT NULL, created INTEGER NOT NULL,
      externalId TEXT, UNIQUE(id,seq,externalId), FOREIGN KEY(id,seq) REFERENCES shipments(id,seq)
    );
    CREATE INDEX IF NOT EXISTS parcelHistory ON shipmentEvents(id,seq,event);
    CREATE TABLE IF NOT EXISTS services (
      id TEXT NOT NULL, num INTEGER NOT NULL, seq INTEGER NOT NULL, kind TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity>0), reason TEXT NOT NULL, stage TEXT NOT NULL,
      created INTEGER NOT NULL, reply TEXT NOT NULL DEFAULT '', reviewed INTEGER,
      sender TEXT, tracking TEXT, returned INTEGER, good INTEGER NOT NULL DEFAULT 0,
      refund INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0,
      outSeq INTEGER, fromStock INTEGER NOT NULL DEFAULT 0, extra INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(id,num), UNIQUE(id,outSeq), FOREIGN KEY(id,seq) REFERENCES shipments(id,seq),
      FOREIGN KEY(id,outSeq) REFERENCES shipments(id,seq)
    );
    CREATE TABLE IF NOT EXISTS servicePhotos (
      id TEXT NOT NULL, num INTEGER NOT NULL, position INTEGER NOT NULL, content BLOB NOT NULL,
      PRIMARY KEY(id,num,position), FOREIGN KEY(id,num) REFERENCES services(id,num)
    );
    CREATE VIEW IF NOT EXISTS serviceTotals AS
      SELECT id,sum(good-fromStock) AS recovery,sum(refund) AS refunds,sum(fee+extra) AS charges,
        sum(stage='待审核') AS pending, sum(stage NOT IN ('已拒绝','已完成','待审核')) AS ongoing
      FROM services GROUP BY id;
  `)
  if (!db.prepare("SELECT 1 FROM pragma_table_info('orders') WHERE name='userId'").get())
    db.exec('ALTER TABLE orders ADD COLUMN userId TEXT')
  db.exec('CREATE INDEX IF NOT EXISTS ordersByUser ON orders(userId,created)')
  // Upgrade the dispatch-only view once for stores created before after-sales support.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('finishedGoods') WHERE name='recovery'").get()) db.exec(`
    BEGIN IMMEDIATE;
    DROP VIEW IF EXISTS finishedGoods;
    CREATE VIEW finishedGoods AS
      WITH receipts AS (
        SELECT id,sum(quantity) AS stocked,max(created) AS stockedAt FROM productionMoves
        WHERE action='完工' GROUP BY id
      ), outgoing AS (
        SELECT id,sum(quantity) AS shipped,sum(CASE WHEN received IS NOT NULL THEN quantity ELSE 0 END) AS received
        FROM shipments s WHERE NOT EXISTS(SELECT 1 FROM services c WHERE c.id=s.id AND c.outSeq=s.seq) GROUP BY id
      )
      SELECT id,stocked,stockedAt,coalesce(shipped,0) AS shipped,coalesce(received,0) AS received,
        coalesce(recovery,0) AS recovery, stocked-coalesce(shipped,0)+coalesce(recovery,0) AS available,
        CASE WHEN received=stocked THEN '已收货' WHEN shipped IS NULL THEN '待发货'
          WHEN shipped<stocked THEN '部分发货' WHEN received>0 THEN '部分收货' ELSE '已发货' END AS freight
      FROM receipts JOIN orders USING(id) LEFT JOIN outgoing USING(id) LEFT JOIN serviceTotals USING(id)
      WHERE stocked=json_extract(snapshot,'$.request.config.quantity');
    COMMIT;
  `)
  db.exec(`
    CREATE TABLE IF NOT EXISTS extraProofs (id TEXT PRIMARY KEY REFERENCES orders(id),secondArt BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS proofs (
      id TEXT PRIMARY KEY REFERENCES orders(id), innerArt BLOB NOT NULL, boxArt BLOB
    );
  `)
  initBilling(db)
  initAuth(db)
  db.exec(`
    CREATE TABLE IF NOT EXISTS invoiceRequests(
      id TEXT NOT NULL REFERENCES orders(id), num INTEGER NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
      info TEXT NOT NULL, stage TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL,
      reviewed INTEGER, PRIMARY KEY(id,num)
    );
    CREATE TABLE IF NOT EXISTS invoiceFiles(
      id TEXT NOT NULL,num INTEGER NOT NULL,red INTEGER NOT NULL CHECK(red IN (0,1)),
      number TEXT COLLATE NOCASE NOT NULL UNIQUE,created INTEGER NOT NULL,digest TEXT NOT NULL UNIQUE,
      content BLOB NOT NULL,PRIMARY KEY(id,num,red),FOREIGN KEY(id,num) REFERENCES invoiceRequests(id,num)
    );
    CREATE VIEW IF NOT EXISTS invoiceTotals AS
      WITH amounts AS (
        SELECT id,sum(IIF(stage='已开票',amount,0)) AS invoiced,
        sum(IIF(stage IN ('待审核','待开票'),amount,0)) AS reservedInvoice,
        sum(stage='待审核') AS invoiceReview,sum(stage='待开票') AS invoiceReady
        FROM invoiceRequests GROUP BY id
      )
      SELECT b.id,b.active,b.due,b.estimated,coalesce(invoiced,0) AS invoiced,
      max(0,b.due-coalesce(invoiced,0)) AS unbilled,coalesce(reservedInvoice,0) AS reservedInvoice,
      coalesce(invoiceReview,0) AS invoiceReview,coalesce(invoiceReady,0) AS invoiceReady,
      max(0,coalesce(invoiced,0)+coalesce(reservedInvoice,0)-b.due) AS invoiceExcess
      FROM orderBalances b LEFT JOIN amounts USING(id);
  `)
  initCatalog(db)
  initCrm(db)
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
export function place(db: DatabaseSync, input: unknown, userId?: string) {
  const parsed = purchaseSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues.find((i) => i.code === 'custom' && i.path[1] === 'inquiry')
    return { error: issue?.message ?? '请检查茶品、文字、数量与联系方式。', code: 422 }
  }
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
      if (userId) db.prepare('UPDATE orders SET userId=coalesce(userId,?) WHERE id=?').run(userId, String(old.id))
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
    const delivery = schedule(book, readSupply(db, book), config, contact.date, !!contact.sample,
      undefined, undefined, contact.inquiry?.reviewDate)
    if (contact.inquiry?.mode === '开发新茶款') {
      delivery.issues = ['新茶研发需先试饮定样，供量、报价及交期待确认']
      delivery.eta = null
      delivery.days = null
      delivery.late = 0
      delivery.stages = []
    }
    const { supplyRevision, estimateDate } = parsed.data
    if ((supplyRevision !== undefined && delivery.revision !== supplyRevision) ||
        (estimateDate && delivery.start !== estimateDate)) {
      db.exec('ROLLBACK')
      return { error: '供货条件已变化，请重新核对交期后提交。', code: 409 }
    }
    // Legacy clients did not review a schedule or specify a structured sample preference.
    const deliveryText = supplyRevision !== undefined || contact.sample !== undefined
      ? deliverySummary(delivery, contact.date, !!contact.sample)
      : undefined
    const state = mailEnabled() ? 'pending' : 'preview'
    const proofs = renderProofs(config, estimate.lot, estimate.second)
    const now = Date.now()
    db.prepare('INSERT INTO orders(id,intent,snapshot,created,userId) VALUES(?,?,?,?,?)').run(
      id,
      key,
      JSON.stringify({ request: parsed.data, estimate, delivery, deliveryText, sheet: enterpriseSheet(config, contact, estimate) }),
      now,
      userId ?? null,
    )
    db.prepare('INSERT INTO proofs VALUES(?,?,?)').run(id, proofs.inner, proofs.box)
    if (proofs.second) db.prepare('INSERT INTO extraProofs VALUES(?,?)').run(id, proofs.second)
    db.prepare('INSERT INTO mail(id,recipient,body,status,updated) VALUES(?,?,?,?,?)').run(
      id,
      state === 'pending' ? process.env.FACTORY_EMAIL! : null,
      letter(config, contact, book) + (deliveryText ? '\n' + deliveryText : ''),
      state,
      now,
    )
    // A submitted inquiry is enough to create a prospect projection.  It is
    // intentionally kept separate from the factory's later deal confirmation.
    linkOrder(db, id, { attribution: parsed.data.attribution })
    const tracking = access(db, id)
    db.exec('COMMIT')
    return { tracking, id, status: state, code: 201 }
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
