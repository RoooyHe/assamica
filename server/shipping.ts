import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { allowedStages, stages, type Shipping, type Parcel, type Trace, type Stage } from '../lib/shipping.ts'

export const carrier = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[\p{L}\p{N} .·（）()&-]+$/u)
export const waybill = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{3,63}$/)
  .transform((s) => s.toUpperCase())
const seq = z.number().int().min(1).max(1000)
const note = z.string().trim().max(160).default('')
const command = z.object({ id: z.string().min(1).max(60), revision: z.number().int().nonnegative() }).strict()
const schema = z.discriminatedUnion('action', [
  command.extend({ action: z.literal('ship'), quantity: z.number().int().min(1).max(500), carrier, waybill }),
  command.extend({ action: z.literal('track'), seq, stage: z.enum(stages), description: note }),
])
const pushSchema = z
  .object({
    carrier,
    waybill,
    stage: z.enum(stages),
    description: note,
    eventId: z.string().trim().min(1).max(100),
    occurredAt: z.number().int().positive(),
  })
  .strict()
const receipt = z.object({ seq }).strict()
type Result = { code: number; error?: string; id?: string }
const conflict = (error: string): Result => ({ code: 409, error })

// The final production posting creates the receipt via the finishedGoods view.
// No separate counter can drift, and old completed orders are included automatically.
export function shipping(db: DatabaseSync, id: string): Shipping | null {
  const row = db.prepare('SELECT * FROM finishedGoods WHERE id=?').get(id)
  if (!row) return null
  const items = db
    .prepare(
      'SELECT seq,quantity,carrier,waybill,sent,received,(SELECT num FROM services c WHERE c.id=s.id AND c.outSeq=s.seq) AS service FROM shipments s WHERE id=? ORDER BY seq DESC',
    )
    .all(id)
  const history = db
    .prepare('SELECT seq,stage,description,created FROM shipmentEvents WHERE id=? ORDER BY event DESC')
    .all(id)
  const byParcel = new Map<number, Trace[]>()
  for (const e of history) {
    const key = Number(e.seq)
    const list = byParcel.get(key) ?? []
    list.push({ stage: e.stage as Stage, description: String(e.description), created: Number(e.created) })
    byParcel.set(key, list)
  }
  const parcels = items.map((p) => {
    const events = byParcel.get(Number(p.seq)) ?? []
    events.push({ stage: '已发货', description: '厂家已登记运单', created: Number(p.sent) })
    if (p.received !== null)
      events.unshift({ stage: '确认收货', description: '客户已确认收货', created: Number(p.received) })
    return { ...p, events } as Parcel
  })
  return {
    recovery: Number(row.recovery),
    stocked: Number(row.stocked),
    created: Number(row.stockedAt),
    available: Number(row.available),
    shipped: Number(row.shipped),
    received: Number(row.received),
    status: row.freight as Shipping['status'],
    parcels,
  }
}

export function change(db: DatabaseSync, fn: () => Result): Result {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    if (result.code === 200) db.exec('COMMIT')
    return result
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
  }
}
export function last(db: DatabaseSync, id: string) {
  return db.prepare('SELECT revision,state FROM followup WHERE id=? ORDER BY revision DESC LIMIT 1').get(id)
}
export function log(db: DatabaseSync, id: string, text: string): Result {
  const row = last(db, id)!
  db.prepare('INSERT INTO followup(id,revision,state,memo,updated) VALUES(?,?,?,?,?)').run(
    id,
    Number(row.revision) + 1,
    String(row.state),
    text,
    Date.now(),
  )
  return { code: 200, id }
}
function trace(
  db: DatabaseSync,
  id: string,
  n: number,
  stage: Stage,
  description: string,
  at: number,
  externalId: string | null,
) {
  const p = db.prepare('SELECT received,sent FROM shipments WHERE id=? AND seq=?').get(id, n)
  if (!p) return conflict('未找到此包裹。')
  if (
    externalId &&
    db.prepare('SELECT 1 FROM shipmentEvents WHERE id=? AND seq=? AND externalId=?').get(id, n, externalId)
  )
    return { code: 200, id }
  if (p.received !== null) return conflict('客户已确认收货，不能再更新物流。')
  const prev = db
    .prepare(
      'SELECT stage,description,created FROM shipmentEvents WHERE id=? AND seq=? ORDER BY event DESC LIMIT 1',
    )
    .get(id, n)
  if (at < Number(prev?.created ?? p.sent) || at > Date.now() + 60000)
    return conflict('物流时间早于上一条记录或晚于当前时间。')
  if (!allowedStages((prev?.stage ?? '已发货') as Trace['stage']).includes(stage))
    return conflict('物流进度已更新，不能回退。')
  if (!externalId && prev?.stage === stage && prev.description === description)
    return conflict('该物流记录已保存。')
  db.prepare(
    'INSERT INTO shipmentEvents(id,seq,stage,description,created,externalId) VALUES(?,?,?,?,?,?)',
  ).run(id, n, stage, description, at, externalId)
  return log(db, id, '包裹 ' + n + ' · ' + stage + (description ? ' · ' + description : ''))
}
export function dispatch(db: DatabaseSync, input: unknown): Result {
  const parsed = schema.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请核对数量、物流公司、运单号和进度说明。' }
  const data = parsed.data
  return change(db, () => {
    const { id, revision } = data
    const current = last(db, id)
    if (!current || current.revision !== revision) return conflict('订单已变更，请重新读取后操作。')
    if (
      current.state !== '已完工' &&
      !(
        data.action === 'track' &&
        db.prepare('SELECT 1 FROM services WHERE id=? AND outSeq=?').get(id, data.seq)
      )
    )
      return conflict('仅已完工且未关闭的订单可发货。')
    if (data.action === 'track')
      return trace(db, id, data.seq, data.stage, data.description, Date.now(), null)
    const inventory = db.prepare('SELECT stocked-shipped AS available FROM finishedGoods WHERE id=?').get(id)
    if (!inventory || data.quantity > Number(inventory.available))
      return conflict('成品库存不足，请核对剩余数量。')
    if (db.prepare('SELECT 1 FROM shipments WHERE carrier=? AND waybill=?').get(data.carrier, data.waybill))
      return conflict('该物流公司和运单号已登记，请核对。')
    const n = Number(db.prepare('SELECT count(*)+1 AS n FROM shipments WHERE id=?').get(id)!.n)
    db.prepare('INSERT INTO shipments(id,seq,quantity,carrier,waybill,sent) VALUES(?,?,?,?,?,?)').run(
      id,
      n,
      data.quantity,
      data.carrier,
      data.waybill,
      Date.now(),
    )
    return log(
      db,
      id,
      '包裹 ' + n + ' · 发货 ' + data.quantity + ' 份 · ' + data.carrier + ' ' + data.waybill,
    )
  })
}
export function trackPush(db: DatabaseSync, input: unknown): Result {
  const parsed = pushSchema.safeParse(input)
  if (!parsed.success) return { code: 422, error: '物流回调格式无效。' }
  const d = parsed.data
  return change(db, () => {
    const p = db
      .prepare('SELECT id,seq FROM shipments WHERE carrier=? AND waybill=?')
      .get(d.carrier, d.waybill)
    if (!p) return { code: 404, error: '未找到该运单。' }
    return trace(db, String(p.id), Number(p.seq), d.stage, d.description, d.occurredAt, d.eventId)
  })
}

// The authenticated order id comes only from the customer access check.
export function receive(db: DatabaseSync, id: string, input: unknown): Result {
  const parsed = receipt.safeParse(input)
  if (!parsed.success) return { code: 422, error: '请选择要确认的包裹。' }
  const n = parsed.data.seq
  return change(db, () => {
    const found = db.prepare('SELECT received FROM shipments WHERE id=? AND seq=?').get(id, n)
    if (!found) return { code: 404, error: '此订单没有该包裹。' }
    if (found.received !== null) return { code: 200, id }
    db.prepare('UPDATE shipments SET received=? WHERE id=? AND seq=? AND received IS NULL').run(
      Date.now(),
      id,
      n,
    )
    db.prepare("UPDATE services SET stage='已完成' WHERE id=? AND outSeq=? AND stage='待收货'").run(id, n)
    return log(db, id, '客户确认收到包裹 ' + n)
  })
}
