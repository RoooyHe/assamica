import { openStore } from '../../../server/orders.ts'
import { trackFunnelEvent } from '../../../server/crm.ts'

const send = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: Request) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return send({ error: '请在本站操作。' }, 403)
  if (!req.headers.get('content-type')?.includes('application/json')) return send({ error: '请求格式错误。' }, 400)
  const input = await req.json().catch(() => null) as any
  if (!input || typeof input.event !== 'string' || typeof input.sessionId !== 'string') return send({ error: '缺少漏斗事件。' }, 400)
  const db = openStore()
  try {
    const result = trackFunnelEvent(db, { event: input.event, sessionId: input.sessionId, data: input.data, demo: input.demo === true })
    return send(result, result.code === 201 ? 201 : result.code)
  } finally {
    db.close()
  }
}
