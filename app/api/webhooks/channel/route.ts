import { openStore } from '../../../../server/orders.ts'
import { channelReceipt } from '../../../../server/channels.ts'

const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: Request) {
  const expected = process.env.ASSAMICA_CHANNEL_CALLBACK_KEY || ''
  const actual = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  if (!expected || actual !== expected) return send({ error: '渠道回执未授权。' }, 401)
  const input = await req.json().catch(() => null) as any
  if (!input || typeof input.queueId !== 'string' || input.queueId.length > 100 || !['delivered', 'failed', 'unsubscribed'].includes(input.result) || (input.providerMessageId !== undefined && (typeof input.providerMessageId !== 'string' || input.providerMessageId.length > 200)) || (input.reason !== undefined && (typeof input.reason !== 'string' || input.reason.length > 240))) return send({ error: '渠道回执格式无效。' }, 422)
  const db = openStore()
  try {
    const result = channelReceipt(db, input)
    return send(result, result.code === 200 ? 200 : result.code)
  } finally { db.close() }
}
