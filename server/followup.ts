import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { states, type Summary, type Detail, type OrderPage, type Log } from '../lib/followup.ts'

const base = `WITH list AS (SELECT o.id,o.created,m.status,coalesce(f.state,'待跟进') AS state,
  coalesce(f.revision,0) AS revision,
  json_extract(o.snapshot,'$.request.contact.name') AS name,
  json_extract(o.snapshot,'$.estimate.lot.origin') AS origin,
  json_extract(o.snapshot,'$.estimate.lot.id') AS lot,
  json_extract(o.snapshot,'$.estimate.lot.year') AS year,
  json_extract(o.snapshot,'$.estimate.lot.process') AS process,
  json_extract(o.snapshot,'$.estimate.pack.name') AS form,
  json_extract(o.snapshot,'$.estimate.pack.unit') AS unit,
  json_extract(o.snapshot,'$.request.config.quantity') AS quantity,
  coalesce(json_extract(o.snapshot,'$.estimate.units'),json_extract(o.snapshot,'$.estimate.lines[0].count')) AS units,
  CASE WHEN json_extract(o.snapshot,'$.request.config.gift') IS NULL THEN '无盒' ELSE json_extract(o.snapshot,'$.estimate.pack.gift') END AS pack,
  json_extract(o.snapshot,'$.estimate.total') AS total
  FROM orders o JOIN mail m ON m.id=o.id LEFT JOIN followup f ON f.id=o.id AND f.revision=(SELECT MAX(revision) FROM followup WHERE id=o.id))`
export function summaries(db: DatabaseSync, query = '', state = '', page = 1): OrderPage {
  const filter =
    " FROM list WHERE (?='' OR state=?) AND instr(lower(id||' '||name||' '||origin||' '||lot),lower(?))>0"
  const args = [state, state, query.trim().slice(0, 80)]
  const total = Number(db.prepare(base + ' SELECT count(*) AS total' + filter).get(...args)!.total)
  const rows = db
    .prepare(base + ' SELECT *' + filter + ' ORDER BY created DESC,id DESC LIMIT 20 OFFSET ?')
    .all(...args, (page - 1) * 20) as unknown as Summary[]
  return { total, rows }
}
export function detail(db: DatabaseSync, id: string): Detail | null {
  const entry = db.prepare(base + ' SELECT * FROM list WHERE id=?').get(id) as unknown as Summary
  if (!entry) return null
  const row = db
    .prepare(
      `SELECT m.body,innerArt,boxArt,secondArt,json_extract(o.snapshot,'$.estimate.edition') AS edition FROM orders o JOIN mail m USING(id) LEFT JOIN proofs USING(id) LEFT JOIN extraProofs USING(id) WHERE o.id=?`,
    )
    .get(id)!
  const images = [row.innerArt, row.boxArt, row.secondArt].flatMap((img) =>
    img instanceof Uint8Array ? ['data:image/jpeg;base64,' + Buffer.from(img).toString('base64')] : [],
  )
  const history = db
    .prepare('SELECT revision,state,memo,updated FROM followup WHERE id=? ORDER BY revision DESC')
    .all(id) as unknown as Log[]
  return { ...entry, history, body: String(row.body), images, edition: String(row.edition) }
}
const update = z
  .object({
    id: z.string().max(60),
    revision: z.number().int().min(0),
    state: z.enum(states),
    memo: z.string().trim().max(500),
  })
  .strict()
export function record(db: DatabaseSync, input: unknown) {
  const parsed = update.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请检查状态与跟进记录。' }
  const { id, revision, state, memo } = parsed.data
  const row = db
    .prepare(
      `INSERT INTO followup (id,revision,state,memo,updated)
    SELECT id,revision+1,?,?,? FROM (${base} SELECT * FROM list WHERE id=?)
    WHERE revision=? AND (state<>? OR ?<>'')`,
    )
    .run(state, memo, Date.now(), id, revision, state, memo)
  if (!row.changes) return { code: 409, error: '订单已更新或没有新的记录，请重新打开后核对。' }
  return { code: 200, order: detail(db, id) }
}
