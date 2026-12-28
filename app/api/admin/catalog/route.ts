import { handleAccess } from '../../../../server/admin'
import { current, publish, revisions } from '../../../../server/catalog'
import { openStore } from '../../../../server/orders'

export function GET(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  const db = openStore()
  try {
    if (new URL(req.url).searchParams.has('history'))
      return Response.json(
        { revisions: revisions(db) },
        { headers: { 'Cache-Control': 'private, no-store' } },
      )
    return Response.json(
      { book: current(db), local: !process.env.ASSAMICA_ADMIN_KEY },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } finally {
    db.close()
  }
}
export async function PUT(req: Request) {
  const denied = handleAccess(req)
  if (denied) return denied
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    Number(req.headers.get('content-length')) > 1400000
  )
    return Response.json({ error: '目录请求格式或大小不正确。' }, { status: 400 })
  const input = await req.json().catch(() => null)
  const db = openStore()
  try {
    const { code, ...result } = publish(db, input)
    return Response.json(result, { status: code })
  } finally {
    db.close()
  }
}
