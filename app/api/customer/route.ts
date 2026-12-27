import { openStore } from '../../../server/orders'
import { allowed, progress, putOriginal } from '../../../server/customer'
import { originalLimit, type Slot } from '../../../lib/customer'
const send = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export async function POST(req: Request) {
  const id = req.headers.get('x-order') ?? '',
    token = req.headers.get('authorization') ?? ''
  if (req.headers.get('sec-fetch-site') === 'cross-site' || !token.startsWith('Bearer '))
    return send({ error: '请使用订单查询码。' }, 403)
  const db = openStore()
  try {
    if (!allowed(db, id, token.slice(7))) return send({ error: '请检查采购单号与查询码。' }, 403)
    const order = progress(db, id)!
    const slot = req.headers.get('x-slot') as Slot | null
    if (slot === null) return send(order)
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
    const error = await putOriginal(
      db,
      id,
      slot,
      Number(req.headers.get('x-version')),
      Buffer.concat(parts),
    )
    return error ? send({ error }, 422) : send(progress(db, id))
  } finally {
    db.close()
  }
}
