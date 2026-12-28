import { normalizeEmail, serializeCookie, SESSION_COOKIE, verifyCode } from '../../../../server/auth.ts'
import { openStore } from '../../../../server/orders.ts'

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { email?: unknown; code?: unknown; name?: unknown } | null
  const email = normalizeEmail(body?.email), code = String(body?.code || '').trim()
  if (!email || !/^\d{6}$/.test(code)) return Response.json({ error: '验证码格式不正确。' }, { status: 422 })
  const db = openStore()
  try {
    const result = verifyCode(db, email, code, String(body?.name || ''))
    if (!result) return Response.json({ error: '验证码无效或已过期。' }, { status: 401 })
    return Response.json({ user: result.user }, { headers: { 'Set-Cookie': serializeCookie(SESSION_COOKIE, result.token, 30 * 24 * 60 * 60) } })
  } finally { db.close() }
}
