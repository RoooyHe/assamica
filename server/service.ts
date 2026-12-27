import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import sharp from 'sharp'
import { kinds, photoLimit, remaining, type Case } from '../lib/service.ts'
import { change, log, last, carrier, waybill } from './shipping.ts'
import { lastBooking } from './production.ts'
import { settle } from './costs.ts'

const positive = z.number().int().positive()
const count = z.number().int().min(0).max(500)
const money = z.number().int().min(0).max(1e12)
const apply = z
  .object({
    seq: positive,
    kind: z.enum(kinds),
    quantity: positive.max(500),
    reason: z.string().trim().min(1).max(500),
    previous: z.number().int().nonnegative(),
  })
  .strict()
const returning = z.object({ num: positive, carrier, waybill }).strict()
const cmd = z.object({ id: z.string().min(1).max(60), revision: positive, num: positive }).strict()
const handle = z.discriminatedUnion('action', [
  cmd.extend({ action: z.enum(['通过', '拒绝']), reply: z.string().trim().min(1).max(500) }),
  cmd.extend({ action: z.literal('验收入库'), good: count, refund: money, fee: money }),
  cmd.extend({ action: z.literal('售后发货'), carrier, waybill, fromStock: count, extra: money }),
])
const invalid = (error: string, code = 422) => ({ error, code })
export function cases(db: DatabaseSync, id: string, admin = false) {
  return db
    .prepare(
      `SELECT num,seq,kind,quantity,reason,stage,created,reply,reviewed,sender,tracking,returned,good,refund,outSeq,fromStock${admin ? ',fee,extra' : ''},
 (SELECT count(*) FROM servicePhotos p WHERE p.id=c.id AND p.num=c.num) AS photos FROM services c WHERE id=? ORDER BY num DESC`,
    )
    .all(id) as unknown as Case[]
}
export function photo(db: DatabaseSync, id: string, params: URLSearchParams) {
  const row = db
    .prepare('SELECT content FROM servicePhotos WHERE id=? AND num=? AND position=?')
    .get(id, Number(params.get('photo')), Number(params.get('position')))
  if (!row) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(row.content as Uint8Array), {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export async function evidence(file: File) {
  const bytes = Buffer.from(await file.arrayBuffer())
  if (!(
    bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ||
    bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
    (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
  ))
    throw Error()
  const source = sharp(bytes, { limitInputPixels: 48000000, failOn: 'warning' })
  const meta = await source.metadata()
  if (!['jpeg', 'png', 'webp'].includes(meta.format) || (meta.pages ?? 1) > 1) throw Error()
  return await source
    .rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' })
    .jpeg({ quality: 84 })
    .toBuffer()
}
export async function submitCase(db: DatabaseSync, id: string, form: FormData) {
  const parsed = apply.safeParse({
    seq: Number(form.get('seq')),
    quantity: Number(form.get('quantity')),
    kind: form.get('kind'),
    reason: form.get('reason'),
    previous: Number(form.get('previous') ?? -1),
  })
  if (!parsed.success) return invalid('请核对包裹、申请数量和问题说明。')
  const { seq, kind, quantity, reason, previous } = parsed.data
  const files = form.getAll('photo')
  if (files.length > 3) return invalid('每次最多上传 3 张问题照片。')
  const images: Buffer[] = []
  for (const file of files) {
    if (typeof file === 'string' || !file.size || file.size > photoLimit)
      return invalid('每张问题照片不能超过 6 MB。')
    try {
      images.push(await evidence(file))
    } catch {
      return invalid('请上传有效的 JPG、PNG 或 WebP 静态照片，最多 4800 万像素。')
    }
  }
  return change(db, () => {
    const parcel = db
      .prepare('SELECT quantity FROM shipments WHERE id=? AND seq=? AND received IS NOT NULL')
      .get(id, seq)
    const all = cases(db, id)
    if (!parcel || all.some((c) => c.outSeq === seq)) return invalid('仅限已确认收货的原订单包裹。', 409)
    if (previous !== all.length || quantity > remaining(all, seq, Number(parcel.quantity)))
      return invalid('售后记录已更新或数量超过可申请余量，请刷新核对。', 409)
    const num = previous + 1
    db.prepare(
      "INSERT INTO services(id,num,seq,kind,quantity,reason,created,stage) VALUES(?,?,?,?,?,?,?,'待审核')",
    ).run(id, num, seq, kind, quantity, reason, Date.now())
    images.forEach((image, i) =>
      db.prepare('INSERT INTO servicePhotos VALUES(?,?,?,?)').run(id, num, i, image),
    )
    return log(db, id, '售后 #' + num + ' · 包裹 ' + seq + ' 申请' + kind + ' × ' + quantity)
  })
}
export function sendBack(db: DatabaseSync, id: string, input: unknown) {
  const parsed = returning.safeParse(input)
  if (!parsed.success) return invalid('请核对寄回物流公司和运单号。')
  const { num, carrier, waybill } = parsed.data
  return change(db, () => {
    const r = db
      .prepare(
        "UPDATE services SET stage='已寄回',sender=?,tracking=? WHERE id=? AND num=? AND stage='待寄回'",
      )
      .run(carrier, waybill, id, num)
    if (!r.changes) return invalid('该申请不在待寄回状态。', 409)
    return log(db, id, '售后 #' + num + ' · 客户寄回 ' + carrier + ' ' + waybill)
  })
}
export function processCase(db: DatabaseSync, input: unknown) {
  const parsed = handle.safeParse(input)
  if (!parsed.success) return invalid('请核对处理意见、数量、费用或运单信息。')
  const d = parsed.data,
    { id, num, action } = d
  return change(db, () => {
    const c = cases(db, id).find((item) => item.num === num)
    const stale = invalid('订单或售后状态已变化，请重新打开订单核对。', 409)
    if (!c || last(db, id)?.revision !== d.revision) return stale
    const title = '售后 #' + num + ' · ' + c.kind + ' · '
    if (d.action === '通过' || d.action === '拒绝') {
      if (c.stage !== '待审核') return stale
      const stage = d.action === '拒绝' ? '已拒绝' : c.kind === '补发' ? '待发出' : '待寄回'
      db.prepare('UPDATE services SET stage=?,reply=?,reviewed=? WHERE id=? AND num=?').run(
        stage,
        d.reply,
        Date.now(),
        id,
        num,
      )
      return log(db, id, title + action + ' · ' + d.reply)
    }
    const plan = lastBooking(db, id)
    if (!plan) return stale
    let text = ''
    if (d.action === '验收入库') {
      if (!['待寄回', '已寄回'].includes(c.stage)) return stale
      if (d.good > c.quantity || (c.kind !== '退货' && d.refund))
        return invalid('请核对合格数量，只有退货可登记退款。')
      const amounts = db
        .prepare(
          `SELECT refunds,coalesce((SELECT json_extract(sheet,'$.revenue') FROM costSheets WHERE id=? ORDER BY revision DESC LIMIT 1),json_extract(snapshot,'$.estimate.total')) AS revenue FROM orders JOIN serviceTotals USING(id) WHERE id=?`,
        )
        .get(id, id)!
      if (d.refund + Number(amounts.refunds) > Number(amounts.revenue))
        return invalid('累计退款不能超过订单成交金额或报价。')
      db.prepare('UPDATE services SET stage=?,returned=?,good=?,fee=?,refund=? WHERE id=? AND num=?').run(
        c.kind === '换货' ? '待发出' : '已完成',
        Date.now(),
        d.good,
        d.fee,
        d.refund,
        id,
        num,
      )
      text = '验收入库 ' + d.good + '，报损 ' + (c.quantity - d.good)
    } else if (d.action === '售后发货') {
      if (c.stage !== '待发出') return stale
      const stock = Number(db.prepare('SELECT recovery FROM serviceTotals WHERE id=?').get(id)!.recovery)
      if (d.fromStock > Math.min(stock, c.quantity)) return invalid('领用数量超过合格退品库存或申请数量。')
      if (db.prepare('SELECT 1 FROM shipments WHERE carrier=? AND waybill=?').get(d.carrier, d.waybill))
        return invalid('该运单已登记。', 409)
      const seq = Number(db.prepare('SELECT count(*)+1 AS n FROM shipments WHERE id=?').get(id)!.n)
      db.prepare('INSERT INTO shipments(id,seq,quantity,carrier,waybill,sent) VALUES(?,?,?,?,?,?)').run(
        id,
        seq,
        c.quantity,
        d.carrier,
        d.waybill,
        Date.now(),
      )
      db.prepare("UPDATE services SET stage='待收货',outSeq=?,fromStock=?,extra=? WHERE id=? AND num=?").run(
        seq,
        d.fromStock,
        d.extra,
        id,
        num,
      )
      text = '包裹 ' + seq + ' 发出 · ' + d.carrier + ' ' + d.waybill + ' · 领用退品 ' + d.fromStock
    } else return stale
    settle(db, id, plan)
    return log(db, id, title + text)
  })
}
