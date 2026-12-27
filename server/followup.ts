import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { originals } from './customer.ts'
import { mailEnabled } from './orders.ts'
import {
  decisions,
  type Review,
  states,
  type Summary,
  type Detail,
  type OrderPage,
  type Log,
} from '../lib/followup.ts'

const base = `WITH list AS (SELECT o.id,o.created,m.status,coalesce(f.state,'待跟进') AS state,
  coalesce(f.revision,0) AS revision,
  (SELECT COUNT(*) FROM originals WHERE id=o.id) AS originalCount,
  (SELECT decision FROM reviews WHERE id=o.id ORDER BY seq DESC LIMIT 1) AS approval,
  json_extract(o.snapshot,'$.request.contact.name') AS name,
  json_extract(o.snapshot,'$.estimate.lot.origin') AS origin,
  json_extract(o.snapshot,'$.estimate.lot.id') AS lot,
  json_extract(o.snapshot,'$.estimate.lot.year') AS year,
  json_extract(o.snapshot,'$.estimate.lot.process') AS process,
  json_extract(o.snapshot,'$.estimate.pack.name') AS form,
  json_extract(o.snapshot,'$.estimate.pack.unit') AS unit,
  json_extract(o.snapshot,'$.request.config.sachet.grams') AS grams,
  json_extract(o.snapshot,'$.request.config.quantity') AS quantity,
  coalesce(json_extract(o.snapshot,'$.estimate.units'),json_extract(o.snapshot,'$.estimate.lines[0].count')) AS units,
  CASE WHEN json_extract(o.snapshot,'$.request.config.gift') IS NULL THEN '无盒' ELSE json_extract(o.snapshot,'$.estimate.pack.gift') END AS pack,
  json_extract(o.snapshot,'$.estimate.total') AS total
  FROM orders o JOIN mail m ON m.id=o.id LEFT JOIN followup f ON f.id=o.id AND f.revision=(SELECT MAX(revision) FROM followup WHERE id=o.id))`
export function dashboard(db: DatabaseSync, days: 7 | 30 | 90, demo: boolean, now = Date.now()) {
  const day = 86400000,
    offset = 8 * 3600000
  const start = Math.floor((now + offset) / day) * day - offset - (days - 1) * day
  const series = Array.from({ length: days }, (_, i) => ({
    date: new Date(start + i * day + offset).toISOString().slice(0, 10),
    count: 0,
    value: 0,
  }))
  const rows = db
    .prepare(
      base +
        ` SELECT created,state,pack,form,total,quantity,approval,status FROM list WHERE created BETWEEN ? AND ? AND (status='preview')=?`,
    )
    .all(start, now, Number(demo))
  const packs = new Map<string, number>()
  let sets = 0,
    total = 0,
    pending = 0,
    errors = 0
  for (const row of rows) {
    const point = series[Math.floor((Number(row.created) - start) / day)]
    point.count++
    point.value += Number(row.total)
    total += Number(row.total)
    sets += Number(row.quantity)
    if (row.approval === '待审批' && row.state !== '已关闭') pending++
    if (row.status === 'failed' || row.status === 'check') errors++
    const name = row.pack === '无盒' ? row.form + ' · 无盒' : String(row.pack)
    packs.set(name, (packs.get(name) ?? 0) + Number(row.quantity))
  }
  return {
    days,
    demo,
    orders: rows.length,
    sets,
    total,
    pending,
    errors,
    series,
    states: states.map((name) => ({ name, count: rows.filter((r) => r.state === name).length })),
    packs: Array.from(packs, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  }
}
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
  const reviews = db
    .prepare('SELECT seq,sample,decision,reason,created,status FROM reviews WHERE id=? ORDER BY seq DESC')
    .all(id) as unknown as Review[]
  return {
    ...entry,
    originals: originals(db, id),
    reviews,
    history,
    body: String(row.body),
    images,
    edition: String(row.edition),
  }
}
const reviewInput = z
  .object({
    id: z.string().max(60),
    seq: z.number().int().min(0),
    sample: z
      .string()
      .trim()
      .min(1)
      .max(48)
      .regex(/^[\p{L}\p{N} ._/-]+$/u),
    decision: z.enum(decisions),
    reason: z.string().trim().max(400),
  })
  .strict()
export function review(db: DatabaseSync, input: unknown) {
  const parsed = reviewInput.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请检查样品编号、审批状态和说明。' }
  const { id, seq, sample, decision, reason } = parsed.data
  if (decision === '需修改' && !reason) return { code: 422, error: '请填写退回原因。' }
  db.exec('BEGIN IMMEDIATE')
  try {
    const current = detail(db, id),
      prev = current?.reviews[0]
    const submit = decision === '待审批'
    if (
      !current ||
      current.state === '已关闭' ||
      (prev?.seq ?? 0) !== seq ||
      (submit
        ? (prev && prev.decision !== '需修改') || current.reviews.some((r) => r.sample === sample)
        : prev?.decision !== '待审批' || prev.sample !== sample)
    ) {
      db.exec('ROLLBACK')
      return { code: 409, error: '请核对订单和审批进度，重新送审请使用新编号。' }
    }
    const now = Date.now(),
      notify = mailEnabled() && current.status !== 'preview'
    db.prepare(
      'INSERT INTO reviews(id,seq,sample,decision,reason,created,recipient,status,updated) VALUES(?,?,?,?,?,?,?,?,?)',
    ).run(
      id,
      seq + 1,
      sample,
      decision,
      reason,
      now,
      notify ? process.env.FACTORY_EMAIL! : null,
      notify ? 'pending' : 'preview',
      now,
    )
    db.exec('COMMIT')
    return { code: 200, order: detail(db, id) }
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw e
  }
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
