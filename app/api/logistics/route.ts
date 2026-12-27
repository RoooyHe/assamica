import { timingSafeEqual } from 'node:crypto'
import { openStore } from '../../../server/orders.ts'
import { trackPush } from '../../../server/shipping.ts'

export async function POST(req: Request) {
  const key = process.env.ASSAMICA_LOGISTICS_KEY
  const auth = Buffer.from(req.headers.get('authorization') ?? '')
  const expected = Buffer.from('Bearer ' + key)
  if (!key || auth.length !== expected.length || !timingSafeEqual(auth, expected))
    return Response.json({ error: '物流回调未授权。' }, { status: 401 })
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 4096
  )
    return Response.json({ error: '回调格式或大小无效。' }, { status: 400 })
  const input = await req.json().catch(() => null)
  const db = openStore()
  try {
    const { error, code } = trackPush(db, input)
    return Response.json(error ? { error } : { ok: true }, {
      status: code,
      headers: { 'Cache-Control': 'no-store' },
    })
  } finally {
    db.close()
  }
}
