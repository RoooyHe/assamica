import { handleAccess } from '../../../../server/admin'
import { readForm } from '../../../../server/form'
import { pdfLimit } from '../../../../lib/invoices'
import { manageInvoice, downloadInvoice } from '../../../../server/invoices'
import { openStore } from '../../../../server/orders'
import { after } from 'next/server'
import { deliver } from '../../../../server/deliver'
import { dashboard, review, detail, record, summaries } from '../../../../server/followup'
import { draftMail } from '../../../../server/proofs'
import { batch } from '../../../../server/production'
import { saveCosts } from '../../../../server/costs'
import { dispatch } from '../../../../server/shipping'
import { photo, processCase } from '../../../../server/service'
import { postPayment, saveRate, voucherImage } from '../../../../server/billing'
const send = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export async function GET(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  const params = new URL(req.url).searchParams
  const id = params.get('id'),
    page = Number(params.get('page') || 1)
  if (!Number.isInteger(page) || page < 1 || page > 1000000) return send({ error: '页码无效。' }, 400)
  const db = openStore()
  try {
    if (params.has('stats')) {
      const days = Number(params.get('stats'))
      if (days !== 7 && days !== 30 && days !== 90) return send({ error: '请选择日期范围。' }, 400)
      return send(dashboard(db, days, params.get('demo') === '1'))
    }
    if (id && params.has('invoiceFile')) return downloadInvoice(db, id, params)
    if (id && params.has('voucher')) return voucherImage(db, id, Number(params.get('voucher')))
    if (id && params.has('photo')) return photo(db, id, params)
    if (id && params.has('original')) {
      const slot = params.get('original')!
      const row = db
        .prepare('SELECT content,ext FROM originals WHERE id=? AND slot=? AND version=?')
        .get(id, slot, Number(params.get('version')))
      if (!row) return send({ error: '该原稿已更新或不存在，请重新查看。' }, 404)
      return new Response(new Uint8Array(row.content as Uint8Array), {
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="' + id + '-' + slot + '.' + row.ext + '"',
        },
      })
    }
    if (!id) {
      db.exec('BEGIN')
      const list = summaries(
        db,
        params.get('q') || '',
        params.get('state') || '',
        page,
        params.get('source') || '',
      )
      db.exec('COMMIT')
      return send(list)
    }
    db.exec('BEGIN')
    const order = detail(db, id)
    db.exec('COMMIT')
    if (!order) return send({ error: '未找到采购单。' }, 404)
    if (params.get('download') === '1') {
      const data = await draftMail(db, id)
      return new Response(Buffer.from(data, 'base64'), {
        headers: {
          'Content-Type': 'message/rfc822',
          'Content-Disposition': 'attachment; filename="' + order.id + '.eml"',
          'Cache-Control': 'private, no-store',
        },
      })
    }
    return send(order)
  } finally {
    db.close()
  }
}
export async function POST(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  if (!new URL(req.url).searchParams.has('invoice')) return send({ error: '无效操作。' }, 400)
  const form = await readForm(req, pdfLimit + 16384)
  if (!form) return send({ error: '请核对开票信息，PDF 不超过 10 MB。' }, 400)
  const db = openStore()
  try {
    const result = await manageInvoice(db, form)
    if (!('id' in result) || !result.id) return send({ error: result.error }, result.code)
    db.exec('BEGIN')
    const order = detail(db, result.id)
    db.exec('COMMIT')
    return send({ order })
  } finally {
    db.close()
  }
}
export async function PATCH(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 8192
  )
    return send({ error: '输入内容太长或格式错误。' }, 400)
  const input = await req.json().catch(() => null)
  const db = openStore()
  try {
    const params = new URL(req.url).searchParams
    if (params.has('rate')) {
      const r = saveRate(db, input)
      return send(r, r.code)
    }
    if (['production', 'costs', 'shipping', 'service', 'billing'].some((k) => params.get(k) === '1')) {
      const result =
        params.get('billing') === '1'
          ? postPayment(db, input)
          : params.get('service') === '1'
            ? processCase(db, input)
            : params.get('shipping') === '1'
              ? dispatch(db, input)
              : params.get('costs') === '1'
                ? saveCosts(db, input)
                : batch(db, input)
      if (!('id' in result) || !result.id) return send({ error: result.error }, result.code)
      db.exec('BEGIN')
      const order = detail(db, result.id)
      db.exec('COMMIT')
      return send({ order })
    }
    const isReview = params.get('review') === '1'
    const { code, ...result } = isReview ? review(db, input) : record(db, input)
    if (isReview && code === 200 && result.order?.reviews[0]?.status === 'pending') {
      const id = result.order.id
      after(() => deliver(id))
    }
    return send(result, code)
  } finally {
    db.close()
  }
}
