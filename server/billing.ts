import type { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  methods,
  toFen,
  refundable,
  type Account,
  type Voucher,
  type Entry,
  type Balance,
} from '../lib/billing.ts'
import { photoLimit } from '../lib/service.ts'
import { change, last, log } from './shipping.ts'
import { evidence } from './service.ts'
import { setDeal, settle } from './costs.ts'
import { lastBooking } from './production.ts'
const percent = z.number().int().min(0).max(100)
const amount = z.number().int().positive().max(1e12)
const ref = z.string().trim().min(1).max(80)
const tender = z.object({ amount, method: z.enum(methods), reference: ref }).strict()
const n = z.number().int().positive()
const base = z.object({ id: z.string().min(1).max(60), revision: n }).strict()
const posting = z.discriminatedUnion('action', [
  base.extend({
    action: z.literal('付款约定'),
    percent,
    gross: z.number().int().min(0).max(1e12).nullable(),
  }),
  base.extend({ action: z.literal('退回凭证'), voucher: n, reason: z.string().trim().min(1).max(240) }),
  base.extend({ action: z.literal('收款'), ...tender.shape, voucher: n.optional() }),
  base.extend({ action: z.literal('退款'), ...tender.shape, service: n.optional() }),
])
const invalid = (error: string, code = 409) => ({ error, code })
export function saveRate(db: DatabaseSync, input: unknown) {
  const d = z.object({ previous: percent, percent }).strict().safeParse(input)
  if (!d.success) return invalid('请输入 0 到 100 的整数比例。', 422)
  return db
    .prepare('UPDATE paymentDefault SET percent=? WHERE key=1 AND percent=?')
    .run(d.data.percent, d.data.previous).changes
    ? { code: 200, error: '' }
    : invalid('默认比例已变化，请刷新核对。')
}
export function account(db: DatabaseSync, id: string, admin = false): Account | null {
  const b = db.prepare('SELECT * FROM orderBalances WHERE id=?').get(id) as unknown as Balance
  if (
    !b ||
    (!b.active &&
      !b.collected &&
      !b.verifying &&
      !b.refundsPaid &&
      !db.prepare('SELECT 1 FROM vouchers WHERE id=?').get(id))
  )
    return null
  const vouchers = db
    .prepare(
      'SELECT num,amount,method,reference,status,created,reason,reviewed FROM vouchers WHERE id=? ORDER BY num DESC',
    )
    .all(id) as unknown as Voucher[]
  const entries = db
    .prepare(
      'SELECT num,kind,amount,method,created,voucher,service' +
        (admin ? ',reference' : '') +
        ' FROM cashLedger WHERE id=? ORDER BY num DESC',
    )
    .all(id) as unknown as Entry[]
  return { ...b, entries, vouchers }
}
export function voucherImage(db: DatabaseSync, id: string, num: number) {
  const row = db.prepare('SELECT image FROM vouchers WHERE id=? AND num=?').get(id, num)
  if (!row) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(row.image as Uint8Array), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
export async function uploadVoucher(db: DatabaseSync, id: string, form: FormData) {
  const parsed = tender.safeParse({
    amount: toFen(String(form.get('amount'))),
    method: form.get('method'),
    reference: form.get('reference'),
  })
  const file = form.get('image')
  if (
    !parsed.success ||
    !file ||
    typeof file === 'string' ||
    !file.size ||
    file.size > photoLimit ||
    form.getAll('image').length !== 1
  )
    return invalid('请填写付款金额、方式和流水号，并附一张不超过 6 MB 的凭证。', 422)
  const d = parsed.data
  let image: Buffer
  try {
    image = await evidence(file)
  } catch {
    return invalid('请上传清晰的 JPG、PNG 或 WebP 静态图片。', 422)
  }
  const digest = createHash('sha256').update(image).digest('hex')
  return change(db, () => {
    const a = account(db, id)
    if (
      !a?.active ||
      d.amount > a.unpaid - a.vouchers.reduce((sum, v) => sum + (v.status === '待核实' ? v.amount : 0), 0)
    )
      return invalid('金额超过未收余额，请核对待核实的凭证。')
    if (
      db
        .prepare("SELECT 1 FROM vouchers WHERE id=? AND (digest=? OR reference=?) AND status<>'已退回'")
        .get(id, digest, d.reference) ||
      db.prepare('SELECT 1 FROM cashLedger WHERE id=? AND reference=?').get(id, d.reference)
    )
      return invalid('该凭证或流水已提交，请勿重复上传。')
    const num = a.vouchers.length + 1
    db.prepare(
      "INSERT INTO vouchers(id,num,amount,method,reference,status,created,digest,image) VALUES(?,?,?,?,?,'待核实',?,?,?)",
    ).run(id, num, d.amount, d.method, d.reference, Date.now(), digest, image)
    return log(db, id, '客户上传付款凭证 #' + num)
  })
}
export function postPayment(db: DatabaseSync, input: unknown) {
  const parsed = posting.safeParse(input)
  if (!parsed.success) return invalid('请检查收退款金额、流水号和凭证信息。', 422)
  const d = parsed.data,
    { id, revision } = d
  return change(db, () => {
    const b = account(db, id, true)
    if (!b || last(db, id)?.revision !== revision) return invalid('订单已变化，请重新读取后核对。')
    if (d.action === '付款约定') {
      if (!b.active || b.verifying) return invalid('请先处理待核凭证。')
      const gross =
        d.gross ??
        Number(
          db
            .prepare("SELECT json_extract(snapshot,'$.estimate.total') AS quote FROM orders WHERE id=?")
            .get(id)!.quote,
        )
      if (gross < Math.max(b.collected, b.credit)) return invalid('成交金额不能低于累计收款或售后抵减金额。')
      const plan = lastBooking(db, id)
      if (!plan || !setDeal(db, id, revision + 1, d.gross)) return invalid('请先确认订单。')
      db.prepare('UPDATE paymentTerms SET percent=? WHERE id=?').run(d.percent, id)
      if (db.prepare('SELECT 1 FROM finishedGoods WHERE id=?').get(id)) settle(db, id, plan)
      return log(
        db,
        id,
        '付款约定 · 定金 ' +
          d.percent +
          '% · 尾款 ' +
          (100 - d.percent) +
          '% · ' +
          (d.gross === null ? '按报价' : '成交') +
          ' ¥' +
          (gross / 100).toFixed(2),
      )
    }
    const now = Date.now()
    if (d.action === '退回凭证') {
      const r = db
        .prepare(
          "UPDATE vouchers SET status='已退回',reason=?,reviewed=? WHERE id=? AND num=? AND status='待核实'",
        )
        .run(d.reason, now, id, d.voucher)
      if (!r.changes) return invalid('凭证已处理。')
      return log(db, id, '退回付款凭证 #' + d.voucher + ' · ' + d.reason)
    }
    if (db.prepare('SELECT 1 FROM cashLedger WHERE reference=?').get(d.reference))
      return invalid('流水号已入账，请勿重复登记。')
    if (d.action === '收款') {
      if (!b.active || d.amount > b.unpaid) return invalid('收款不能超过未收金额。')
      if (d.voucher) {
        const v = b.vouchers.find((v) => v.num === d.voucher && v.status === '待核实')
        if (!v || v.amount !== d.amount || v.method !== d.method || v.reference !== d.reference)
          return invalid('凭证和入账信息不符或已核实。')
        db.prepare("UPDATE vouchers SET status='已确认',reviewed=? WHERE id=? AND num=?").run(
          now,
          id,
          d.voucher,
        )
      } else if (b.verifying) return invalid('请先核实或退回待处理凭证，避免重复入账。')
    } else {
      if (b.active) {
        const c = db
          .prepare(
            "SELECT refund FROM services WHERE id=? AND num=? AND kind='退货' AND returned IS NOT NULL",
          )
          .get(id, d.service ?? 0)
        if (!c || d.amount > refundable(b, d.service!, Number(c.refund)))
          return invalid('退款超过本次售后可退余额或实际到账金额。')
      } else if (d.service || d.amount > b.excess) return invalid('退款超过终止订单实收余额。')
    }
    const num = Number(db.prepare('SELECT coalesce(max(num),0)+1 AS n FROM cashLedger WHERE id=?').get(id)!.n)
    db.prepare('INSERT INTO cashLedger VALUES(?,?,?,?,?,?,?,?,?)').run(
      id,
      num,
      d.action,
      d.amount,
      d.method,
      d.reference,
      now,
      d.action === '收款' ? (d.voucher ?? null) : null,
      d.action === '退款' ? (d.service ?? null) : null,
    )
    return log(db, id, d.action + ' ¥' + (d.amount / 100).toFixed(2) + ' · ' + d.method + ' · ' + d.reference)
  })
}
