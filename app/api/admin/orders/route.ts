import { handleAccess } from '../../../../server/admin'
import { openStore } from '../../../../server/orders'
import { after } from 'next/server'
import { deliver } from '../../../../server/deliver'
import { review, detail, record, summaries } from '../../../../server/followup'
import { draftMail } from '../../../../server/proofs'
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
    if (!id) return send(summaries(db, params.get('q') || '', params.get('state') || '', page))
    const order = detail(db, id)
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
    const isReview = new URL(req.url).searchParams.get('review') === '1'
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
