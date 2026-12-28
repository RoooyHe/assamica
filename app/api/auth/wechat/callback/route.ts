import { serializeCookie, SESSION_COOKIE, WECHAT_STATE_COOKIE, signInWithWechat } from '../../../../../server/auth.ts'
import { openStore } from '../../../../../server/orders.ts'

function cookie(req: Request, name: string) {
  return (req.headers.get('cookie') || '').split(';').map((x) => x.trim()).find((x) => x.startsWith(name + '='))?.slice(name.length + 1) || ''
}

export async function GET(req: Request) {
  const url = new URL(req.url), code = url.searchParams.get('code') || '', state = url.searchParams.get('state') || ''
  let savedState = ''
  try { savedState = decodeURIComponent(cookie(req, WECHAT_STATE_COOKIE)) } catch { savedState = '' }
  if (!code || !state || savedState !== state) return Response.json({ error: '微信登录状态已失效，请重新扫码。' }, { status: 400 })
  const db = openStore()
  try {
    const result = await signInWithWechat(db, code)
    if (!result) return Response.json({ error: '微信登录失败，请稍后重试。' }, { status: 401 })
    return new Response(null, { status: 307, headers: { Location: '/', 'Set-Cookie': serializeCookie(SESSION_COOKIE, result.token, 30 * 24 * 60 * 60) } })
  } finally { db.close() }
}
