import { timingSafeEqual } from 'node:crypto'
export function handleAccess(req: Request) {
  const host = req.headers.get('host') || ''
  const origin = req.headers.get('origin')
  if (
    req.headers.get('sec-fetch-site') === 'cross-site' ||
    (origin && origin !== 'https://' + host && origin !== 'http://' + host)
  )
    return Response.json({ error: '请从同一站点打开后台。' }, { status: 403 })
  const secret = process.env.ASSAMICA_ADMIN_KEY
  if (!secret) {
    if (process.env.NODE_ENV === 'development' && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return
    return Response.json({ error: '管理入口未启用，请在服务端设置 ASSAMICA_ADMIN_KEY。' }, { status: 403 })
  }
  const actual = Buffer.from(req.headers.get('authorization') || ''),
    expected = Buffer.from('Bearer ' + secret)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return Response.json({ error: '请使用厂家管理密钥登录。' }, { status: 401 })
}
