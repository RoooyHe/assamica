import type { DatabaseSync } from 'node:sqlite'
import { catalogSchema, defaultCatalog, type Catalog } from '../lib/catalog.ts'

export function initCatalog(db: DatabaseSync) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS catalogs (revision INTEGER PRIMARY KEY, snapshot TEXT NOT NULL, created INTEGER NOT NULL)',
  )
  db.prepare('INSERT OR IGNORE INTO catalogs VALUES(1,?,?)').run(JSON.stringify(defaultCatalog), Date.now())
}
export function current(db: DatabaseSync): Catalog {
  const row = db.prepare('SELECT snapshot FROM catalogs ORDER BY revision DESC LIMIT 1').get()!
  const book: Catalog = JSON.parse(String(row.snapshot))
  // Older catalogs predate the region / village / species fields. Backfill
  // the sample batches by ID so existing orders keep their original snapshot.
  book.lots = book.lots.map((lot) => {
    const sample = defaultCatalog.lots.find((item) => item.id === lot.id)
    return sample
      ? {
          ...lot,
          region: lot.region ?? sample.region,
          village: lot.village ?? sample.village,
          species: lot.species ?? sample.species,
          marketFactor: lot.marketFactor ?? sample.marketFactor,
        }
      : lot
  })
  // Preserve existing price books created before the twin box was introduced.
  book.fees.doubleGift ??= defaultCatalog.fees.doubleGift
  book.fees.linen ??= defaultCatalog.fees.linen
  book.fees.pearl ??= defaultCatalog.fees.pearl
  book.templates ??= defaultCatalog.templates
  return book
}
export function revisions(db: DatabaseSync) {
  const rows = db
    .prepare('SELECT revision, snapshot, created FROM catalogs ORDER BY revision DESC LIMIT 50')
    .all()
  return rows.map((row) => {
    const book: Catalog = JSON.parse(String(row.snapshot))
    return {
      edition: book.edition,
      revision: Number(row.revision),
      created: Number(row.created),
      lots: book.lots.length,
      enabled: book.lots.filter((lot) => lot.enabled).length,
    }
  })
}
export function publish(db: DatabaseSync, input: unknown) {
  const parsed = catalogSchema.safeParse(input)
  if (!parsed.success)
    return { code: 422, error: '请检查产品资料、出处、价格和批次编号，避免重复的在售规格。' }
  db.exec('BEGIN IMMEDIATE')
  try {
    const old = current(db)
    if (old.edition !== parsed.data.edition) {
      db.exec('ROLLBACK')
      return { code: 409, error: '目录已被更新，请刷新后台后重新编辑。' }
    }
    const nextIds = new Set(parsed.data.lots.map((l) => l.id))
    if (old.lots.some((l) => !nextIds.has(l.id))) {
      db.exec('ROLLBACK')
      return { code: 422, error: '历史批次需保留，可选择下架。' }
    }
    const revision = Number(db.prepare('SELECT max(revision) as rev FROM catalogs').get()!.rev) + 1
    const book = { ...parsed.data, edition: 'v' + revision }
    db.prepare('INSERT INTO catalogs VALUES(?,?,?)').run(revision, JSON.stringify(book), Date.now())
    db.exec('COMMIT')
    return { code: 200, book }
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
