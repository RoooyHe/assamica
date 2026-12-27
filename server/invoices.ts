import type { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import { z } from 'zod'
import { toFen } from '../lib/billing.ts'
import { invoiceAvailable, pdfLimit, type Invoice, type InvoiceBook } from '../lib/invoices.ts'
import { change, log, last } from './shipping.ts'

const text = z.string().trim().max(160)
const infoSchema = z
  .object({
    buyer: z.enum(['企业', '个人']),
    type: z.enum(['普通发票', '专用发票']),
    title: text.min(1),
    taxId: z.string().trim().toUpperCase().max(32),
    address: text.default(''),
    phone: z.string().trim().max(32).default(''),
    bank: text.default(''),
    account: z.string().trim().max(64).default(''),
    email: z.string().trim().max(160).email().or(z.literal('')).default(''),
  })
  .strict()
const integer = z.number().int().positive()
const refusal = (error: string, code = 409) => ({ error, code })
function totals(db: DatabaseSync, id: string) {
  return db.prepare('SELECT * FROM invoiceTotals WHERE id=?').get(id) as unknown as
    Omit<InvoiceBook, 'requests'> | undefined
}
export function invoiceBook(db: DatabaseSync, id: string): InvoiceBook | null {
  const row = totals(db, id)
  if (!row) return null
  const requests = db
    .prepare(
      `SELECT r.num,r.amount,r.stage,r.info,r.created,r.reviewed,r.reason,
 f.number,f.created AS issued,red.number AS redNumber,red.created AS reversed FROM invoiceRequests r
 LEFT JOIN invoiceFiles f ON r.id=f.id AND r.num=f.num AND f.red=0
 LEFT JOIN invoiceFiles red ON r.id=red.id AND r.num=red.num AND red.red=1
 WHERE r.id=? ORDER BY r.num DESC`,
    )
    .all(id)
    .map((r) => ({ ...r, info: JSON.parse(String(r.info)) })) as Invoice[]
  return row.active || requests.length ? { ...row, requests } : null
}
export function customerInvoice(db: DatabaseSync, id: string, form: FormData) {
  if (form.get('action') === '撤回') {
    const num = Number(form.get('num'))
    if (!integer.safeParse(num).success) return refusal('请选择要撤回的申请。', 422)
    return change(db, () => {
      const result = db
        .prepare(
          "UPDATE invoiceRequests SET stage='已撤回',reviewed=? WHERE id=? AND num=? AND stage='待审核'",
        )
        .run(Date.now(), id, num)
      return result.changes ? log(db, id, '客户撤回开票申请 #' + num) : refusal('申请已处理，不能撤回。')
    })
  }
  const { action, amount, previous, ...profile } = Object.fromEntries(form)
  const parsed = infoSchema.safeParse(profile)
  const fen = toFen(String(amount))
  if (action !== '申请' || !parsed.success || !integer.safeParse(fen).success)
    return refusal('请核对发票抬头、开票金额和联系信息。', 422)
  const info = parsed.data
  if (info.buyer === '企业' && !/^[A-Z0-9]{8,32}$/.test(info.taxId))
    return refusal('请填写有效的企业税号。', 422)
  if (
    info.buyer === '个人' &&
    (info.type !== '普通发票' || info.taxId || info.bank || info.account || info.address || info.phone)
  )
    return refusal('个人抬头请选择普通发票。', 422)
  return change(db, () => {
    const balance = totals(db, id)
    const count = Number(db.prepare('SELECT count(*) AS n FROM invoiceRequests WHERE id=?').get(id)!.n)
    if (!balance?.active || fen > invoiceAvailable(balance) || String(count) !== previous)
      return refusal('开票额度或申请记录已变化，请刷新后核对。')
    db.prepare(
      "INSERT INTO invoiceRequests(id,num,amount,info,stage,created) VALUES(?,?,?,?,'待审核',?)",
    ).run(id, count + 1, fen, JSON.stringify(info), Date.now())
    return log(db, id, '开票申请 #' + (count + 1) + ' · ¥' + (fen / 100).toFixed(2))
  })
}

const command = z
  .object({
    id: z.string().min(1).max(60),
    num: z.coerce.number().int().positive(),
    revision: z.coerce.number().int().positive(),
    action: z.enum(['通过', '退回', '开票', '冲红']),
    reason: z.string().trim().max(300).default(''),
    number: z.string().trim().toUpperCase().default(''),
  })
  .strict()
export async function manageInvoice(db: DatabaseSync, form: FormData) {
  const { pdf, ...fields } = Object.fromEntries(form)
  const parsed = command.safeParse(fields)
  if (!parsed.success) return refusal('请核对申请编号及开票操作。', 422)
  const { id, num, action, revision, number, reason } = parsed.data
  const red = action === '冲红'
  if ((action === '退回' || red) && !reason) return refusal('请填写处理原因。', 422)
  let bytes: Buffer | undefined
  if (action === '开票' || red) {
    if (!/^[A-Z0-9][A-Z0-9_-]{3,39}$/.test(number))
      return refusal('请输入 4–40 位发票号码，支持字母、数字、下划线和连字符。', 422)
    if (
      !pdf ||
      typeof pdf === 'string' ||
      form.getAll('pdf').length !== 1 ||
      !pdf.size ||
      pdf.size > pdfLimit
    )
      return refusal('请上传一份不超过 10 MB 的电子发票 PDF。', 422)
    bytes = Buffer.from(await pdf.arrayBuffer())
    try {
      if (!bytes.subarray(0, 5).equals(Buffer.from('%PDF-')) || !bytes.subarray(-1024).includes('%%EOF'))
        throw Error()
      const document = await PDFDocument.load(bytes, { updateMetadata: false })
      if (!document.getPageCount()) throw Error()
    } catch {
      return refusal('文件无法读取，请上传未加密、完整的 PDF 发票。', 422)
    }
  }
  return change(db, () => {
    const b = totals(db, id)
    const request = db.prepare('SELECT stage,amount FROM invoiceRequests WHERE id=? AND num=?').get(id, num)
    const stale = refusal('订单或申请状态已更新，请重新打开核对。')
    if (!request || !b || last(db, id)?.revision !== revision) return stale
    const stage = request.stage
    const now = Date.now()
    if (action === '退回') {
      if (stage !== '待审核' && stage !== '待开票') return stale
      db.prepare("UPDATE invoiceRequests SET stage='已退回',reason=?,reviewed=? WHERE id=? AND num=?").run(
        reason,
        now,
        id,
        num,
      )
    } else {
      if (!red && (!b.active || b.invoiceExcess > 0))
        return refusal('订单金额已变化，请先退回超额申请或核对已开发票。')
      if (action === '通过') {
        if (stage !== '待审核') return stale
        db.prepare("UPDATE invoiceRequests SET stage='待开票',reviewed=? WHERE id=? AND num=?").run(
          now,
          id,
          num,
        )
      } else {
        if (!bytes || stage !== (red ? '已开票' : '待开票')) return stale
        const digest = createHash('sha256').update(bytes).digest('hex')
        if (db.prepare('SELECT 1 FROM invoiceFiles WHERE number=? OR digest=?').get(number, digest))
          return refusal('该发票号码或文件已登记，请勿重复上传。')
        db.prepare(
          'INSERT INTO invoiceFiles(id,num,red,number,created,digest,content) VALUES(?,?,?,?,?,?,?)',
        ).run(id, num, +red, number, now, digest, bytes)
        db.prepare('UPDATE invoiceRequests SET stage=?,reason=? WHERE id=? AND num=?').run(
          red ? '已冲红' : '已开票',
          red ? reason : '',
          id,
          num,
        )
      }
    }
    return log(
      db,
      id,
      '发票 #' +
        num +
        ' · ' +
        action +
        ' · ¥' +
        (Number(request.amount) / 100).toFixed(2) +
        (number ? ' · ' + number : ''),
    )
  })
}
export function downloadInvoice(db: DatabaseSync, id: string, params: URLSearchParams) {
  const num = Number(params.get('invoiceFile')),
    red = params.get('red') === '1'
  const file = db
    .prepare('SELECT content,number FROM invoiceFiles WHERE id=? AND num=? AND red=?')
    .get(id, num, +red)
  if (!file) return Response.json({ error: '未找到本单发票。' }, { status: 404 })
  return new Response(new Uint8Array(file.content as Uint8Array), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="invoice-' + file.number + '.pdf"',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  })
}
