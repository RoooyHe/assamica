import { serializeCookie, WECHAT_STATE_COOKIE, wechatAuthorizeUrl, wechatConfigured, wechatState } from '../../../../../server/auth.ts'

export function GET() {
  if (!wechatConfigured()) return Response.json({ error: '微信登录尚未配置，请先填写开放平台参数。' }, { status: 503 })
  const state = wechatState()
  return Response.json({ url: wechatAuthorizeUrl(state) }, { headers: { 'Set-Cookie': serializeCookie(WECHAT_STATE_COOKIE, state, 600, true), 'Cache-Control': 'no-store' } })
}
