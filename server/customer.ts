import type { DatabaseSync } from 'node:sqlite'
import { timingSafeEqual } from 'node:crypto'
import sharp from 'sharp'
import { inactive } from '../lib/followup.ts'
import { reserved } from './reservations.ts'
import { counts, lastBooking } from './production.ts'
import { shipping } from './shipping.ts'
import { cases } from './service.ts'
import { account } from './billing.ts'
import { invoiceBook } from './invoices.ts'
import { originalLimit, type Progress, type Original, type Slot } from '../lib/customer.ts'
import { latestRound, withTastings } from './tasting.ts'

export function allowed(db: DatabaseSync, id: string, code: string) {
  if (!/^AS-[0-9A-F]{8}-[0-9A-F]{4}$/.test(id) || !/^[0-9a-f]{32}$/.test(code)) return false
  const row = db.prepare('SELECT code FROM buyerAccess WHERE id=?').get(id)
  return !!row && timingSafeEqual(Buffer.from(code), Buffer.from(String(row.code)))
}

export function originals(db: DatabaseSync, id: string) {
  return db
    .prepare(
      'SELECT slot,version,updated,ext,width,height,length(content) AS bytes FROM originals WHERE id=? ORDER BY updated',
    )
    .all(id) as unknown as Original[]
}

// Return only customer-facing fields. No contact data, sample numbers or internal comments.
export function progress(db: DatabaseSync, id: string): Progress | null {
  const order = db
    .prepare(
      `SELECT o.created,m.status,json_extract(o.snapshot,'$.estimate.total') as total,
 json_extract(o.snapshot,'$.request.config.quantity') as quantity,
 json_extract(o.snapshot,'$.sheet') as sheet,
 json_extract(o.snapshot,'$.request.contact.inquiry.mode') as mode,
 json_extract(o.snapshot,'$.request.contact.inquiry.sampleKind') as sampleKind,
 coalesce(json_extract(p.plan,'$.reviewDate'),json_extract(o.snapshot,'$.request.contact.inquiry.reviewDate')) as reviewDate,
 json_extract(p.plan,'$.supply') as supplyStatus,
 json_extract(p.plan,'$.promised') as promised,
 json_extract(o.snapshot,'$.request.contact.date') as arrival,
 json_extract(o.snapshot,'$.request.config.sachet.grams') as grams,
 json_extract(o.snapshot,'$.request.config.inner.title') as title,
 json_extract(o.snapshot,'$.estimate.pack.pack') as form,
 json_extract(o.snapshot,'$.estimate.pack.gift') as gift,
 json_type(o.snapshot,'$.request.config.gift')='object' as boxed,
 json_type(o.snapshot,'$.request.config.secondArt')='object' as separate
 FROM orders o JOIN mail m USING(id)
 LEFT JOIN inquiryPlans p ON p.id=o.id AND p.revision=(SELECT MAX(revision) FROM inquiryPlans WHERE id=o.id)
 WHERE o.id=?`,
    )
    .get(id)
  if (!order) return null
  const history = db.prepare('SELECT state,updated FROM followup WHERE id=? ORDER BY revision').all(id)
  const work = counts(db, id)
  const booking = reserved(db, id) ?? (work.completed === order.quantity ? lastBooking(db, id) : null)
  const unit = order.grams ? (order.boxed ? '盒' : '包') : '套'
  const batches = db
    .prepare("SELECT quantity,created FROM productionMoves WHERE id=? AND action='完工' ORDER BY revision")
    .all(id)
  const samples = db.prepare('SELECT decision,created FROM reviews WHERE id=? ORDER BY seq').all(id)
  const state = String(history.at(-1)?.state ?? '待跟进'),
    approval = samples.length ? String(samples.at(-1)!.decision) : null
  const slots: Slot[] = ['inner']
  if (order.separate) slots.push('second')
  if (order.boxed) slots.push('box')
  const events = [
    { label: '采购单已保存', at: Number(order.created) },
    ...batches.map((b) => ({ label: '本批完工 ' + b.quantity + ' ' + unit, at: Number(b.created) })),
    ...history
      .filter((h, i) => h.state !== (history[i - 1]?.state ?? '待跟进'))
      .map((h) => ({ label: String(h.state), at: Number(h.updated) })),
    ...samples.map((s) => ({ label: '打样 · ' + s.decision, at: Number(s.created) })),
  ].sort((a, b) => b.at - a.at)
  return {
    id,
    shipping:shipping(db,id),
    invoices:invoiceBook(db,id),
    billing:account(db,id),
    services:cases(db,id),
    created: Number(order.created),
    ...withTastings(db, id, order.sheet ? JSON.parse(String(order.sheet)) : null),
    total: order.mode === '开发新茶款' ? 0 : Number(order.total),
    ...(order.mode ? { inquiryMode: String(order.mode) } : {}),
    ...(order.sampleKind ? { sampleKind: String(order.sampleKind) } : {}),
    ...(order.reviewDate ? { reviewDate: String(order.reviewDate) } : {}),
    ...(order.arrival ? { arrival: String(order.arrival) } : {}),
    ...(!inactive(state) && order.supplyStatus ? { supplyStatus: String(order.supplyStatus) } : {}),
    ...(!inactive(state) && order.promised ? { promised: String(order.promised) } : {}),
    quantity: Number(order.quantity),
    title: String(order.title),
    pack: String(order.boxed ? order.gift : order.form) + (order.grams ? ' · ' + order.grams + ' g/包' : ''),
    purchaseUnit: unit,
    work: booking || work.issued ? work : undefined,
    state,
    production: booking
      ? {
          first: booking.slots[0].date,
          last: booking.slots.at(-1)!.date,
          eta: booking.eta!,
          demo: booking.demo,
        }
      : undefined,
    approval,
    demo: order.status === 'preview',
    events,
    slots,
    originals: originals(db, id),
    editable: !inactive(state) && !work.issued && (!approval || approval === '需修改'),
    tasting: latestRound(db, id),
  }
}

export async function putOriginal(db: DatabaseSync, id: string, slot: Slot, version: number, file: Buffer) {
  if (!file.length || file.length > originalLimit) return '单份原稿最大 12 MB。'
  const png = file.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  if (!png && !file.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return '仅接受 PNG 或 JPEG 原稿。'
  let width: number, height: number
  try {
    const source = sharp(file, { limitInputPixels: 48000000, failOn: 'warning' })
    const meta = await source.metadata()
    if (meta.format !== (png ? 'png' : 'jpeg') || (meta.pages ?? 1) > 1) throw Error()
    width = meta.width
    height = meta.height
    await source.resize({ width: 64, height: 64, fit: 'inside' }).toBuffer()
  } catch {
    return '无法读取，请上传完整的单帧图片，最多 4800 万像素。'
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const order = progress(db, id),
      old = order?.originals.find((o) => o.slot === slot)
    if (!order?.editable || !order.slots.includes(slot) || (old?.version ?? 0) !== version)
      return '订单或原稿已更新，请刷新后核对。'
    const used = Number(db.prepare('SELECT sum(length(content)) AS n FROM originals').get()!.n ?? 0)
    if (used + file.length - (old?.bytes ?? 0) > 1024 ** 3) return '原稿存储已满，请联系厂家。'
    db.prepare(
      'INSERT OR REPLACE INTO originals(id,slot,version,ext,width,height,updated,content) VALUES(?,?,?,?,?,?,?,?)',
    ).run(id, slot, version + 1, png ? 'png' : 'jpg', width, height, Date.now(), file)
    db.exec('COMMIT')
    return null
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
  }
}
