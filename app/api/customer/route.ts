import { openStore } from '../../../server/orders.ts'
import { allowed, progress, putOriginal } from '../../../server/customer.ts'
import { originalLimit, type Slot } from '../../../lib/customer.ts'
import { receive } from '../../../server/shipping.ts'
import { submitCase, sendBack, photo } from '../../../server/service.ts'
import { photoLimit } from '../../../lib/service.ts'
import { uploadVoucher, voucherImage } from '../../../server/billing.ts'

import { readForm } from '../../../server/form.ts'
import { customerInvoice, downloadInvoice } from '../../../server/invoices.ts'
const send = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
async function handle(req: Request) {
  const id = req.headers.get('x-order') ?? '',
    token = req.headers.get('authorization') ?? ''
  if (req.headers.get('sec-fetch-site') === 'cross-site' || !token.startsWith('Bearer '))
    return send({ error: '请使用订单查询码。' }, 403)
  const db = openStore()
  try {
    if (!allowed(db, id, token.slice(7))) return send({ error: '请检查采购单号与查询码。' }, 403)
    const params = new URL(req.url).searchParams
    if (params.has('invoiceFile')) return downloadInvoice(db, id, params)
    if (params.has('voucher')) return voucherImage(db, id, Number(params.get('voucher')))
    if (params.has('photo')) return photo(db, id, params)
    if (req.method === 'POST' && params.has('invoice')) {
      const form = await readForm(req, 16384)
      if (!form) return send({ error: '请核对开票申请信息。' }, 400)
      const result = customerInvoice(db, id, form)
      if (result.error) return send({ error: result.error }, result.code)
    } else if (req.method === 'POST' && params.has('billing')) {
      const form = await readForm(req, photoLimit + 16384)
      if (!form) return send({ error: '请检查凭证文件和付款信息。' }, 400)
      const result = await uploadVoucher(db, id, form)
      if (result.error) return send({ error: result.error }, result.code)
    } else if (req.method === 'POST' && params.has('service')) {
      const form = await readForm(req, 3 * photoLimit + 16384)
      if (!form) return send({ error: '请检查申请内容，照片最多 3 张，每张不超过 6 MB。' }, 400)
      const result = await submitCase(db, id, form)
      if (result.error) return send({ error: result.error }, result.code)
    }
    if (req.method === 'PATCH') {
      if (
        !req.headers.get('content-type')?.startsWith('application/json') ||
        Number(req.headers.get('content-length')) > 512
      )
        return send({ error: '请核对包裹信息。' }, 400)
      const result = (params.has('service') ? sendBack : receive)(db, id, await req.json().catch(() => null))
      if (result.error) return send({ error: result.error }, result.code)
    }
    db.exec('BEGIN')
    const order = progress(db, id)!
    db.exec('COMMIT')
    const slot = req.headers.get('x-slot') as Slot | null
    if (
      slot === null ||
      req.method === 'PATCH' ||
      params.has('service') ||
      params.has('billing') ||
      params.has('invoice')
    )
      return send(order)
    if (!order.editable || !order.slots.includes(slot))
      return send({ error: '此订单暂不能上传该原稿。' }, 409)
    const reader = req.body?.getReader()
    const tooLarge = () => send({ error: '单份原稿最大 12 MB。' }, 413)
    if (!reader || Number(req.headers.get('content-length')) > originalLimit) return tooLarge()
    const parts: Uint8Array[] = []
    let total = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      total += value.length
      if (total > originalLimit) {
        await reader.cancel()
        return tooLarge()
      }
      parts.push(value)
    }
    const error = await putOriginal(db, id, slot, Number(req.headers.get('x-version')), Buffer.concat(parts))
    return error ? send({ error }, 422) : send(progress(db, id))
  } finally {
    db.close()
  }
}
export { handle as POST, handle as PATCH }
