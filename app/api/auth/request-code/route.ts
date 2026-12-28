import { issueCode, normalizeEmail, sendCode } from '../../../../server/auth.ts'
import { openStore } from '../../../../server/orders.ts'

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { email?: unknown } | null
  const email = normalizeEmail(body?.email)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return Response.json({ error: '请输入有效的邮箱地址。' }, { status: 422 })
  const db = openStore()
  try {
    const { code, expires } = issueCode(db, email)
    const delivered = await sendCode(email, code).catch(() => false)
    if (!delivered && process.env.NODE_ENV === 'production') return Response.json({ error: '邮件服务暂不可用，请稍后再试。' }, { status: 503 })
    return Response.json({ ok: true, expires, ...(delivered ? {} : { devCode: code }) })
  } finally { db.close() }
}
