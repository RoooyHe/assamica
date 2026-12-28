import { createHash, randomInt, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto'
import { createTransport } from 'nodemailer'
import { openStore } from './orders.ts'
import { initAuth } from './authSchema.ts'
import type { DatabaseSync } from 'node:sqlite'

export const SESSION_COOKIE = 'assamica_session'
export const WECHAT_STATE_COOKIE = 'assamica_wechat_state'
const CODE_TTL = 10 * 60 * 1000
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000

export type AuthUser = { id: string; email: string | null; name: string; role: 'customer' | 'admin' }

export function normalizeEmail(value: unknown) {
  return String(value ?? '').trim().toLowerCase()
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function user(row: any): AuthUser {
  return { id: String(row.id), email: row.email ? String(row.email) : null, name: String(row.name || ''), role: row.role === 'admin' ? 'admin' : 'customer' }
}

function cookieValue(req: Request, name: string) {
  const header = req.headers.get('cookie') || ''
  const found = header.split(';').map((part) => part.trim()).find((part) => part.startsWith(name + '='))
  if (!found) return ''
  try { return decodeURIComponent(found.slice(name.length + 1)) } catch { return '' }
}

export function serializeCookie(name: string, value: string, maxAge: number, httpOnly = true) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${httpOnly ? '; HttpOnly' : ''}${secure}`
}

export function clearSessionCookie() {
  return serializeCookie(SESSION_COOKIE, '', 0)
}

export function issueCode(db: DatabaseSync, email: string) {
  initAuth(db)
  const code = String(randomInt(100000, 1000000))
  const now = Date.now()
  db.prepare('DELETE FROM authCodes WHERE email=? OR expires<?').run(email, now)
  db.prepare('INSERT INTO authCodes(email,codeHash,expires,attempts,created) VALUES(?,?,?,?,?)').run(email, digest(code), now + CODE_TTL, 0, now)
  return { code, expires: now + CODE_TTL }
}

export async function sendCode(email: string, code: string) {
  if (!process.env.SMTP_HOST || !process.env.MAIL_FROM) return false
  const transport = createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  })
  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: '鲜普活茶登录验证码',
    text: `你的登录验证码是 ${code}，10 分钟内有效。如非本人操作，请忽略此邮件。`,
  })
  return true
}

export function verifyCode(db: DatabaseSync, email: string, code: string, name = ''): { token: string; user: AuthUser } | null {
  initAuth(db)
  const row: any = db.prepare('SELECT * FROM authCodes WHERE email=? ORDER BY created DESC LIMIT 1').get(email)
  if (!row || Number(row.expires) < Date.now() || Number(row.attempts) >= 5) return null
  const actual = Buffer.from(digest(code)), expected = Buffer.from(String(row.codeHash))
  db.prepare('UPDATE authCodes SET attempts=attempts+1 WHERE id=?').run(row.id)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  db.prepare('DELETE FROM authCodes WHERE email=?').run(email)
  const now = Date.now()
  const existing: any = db.prepare('SELECT * FROM users WHERE email=?').get(email)
  const id = existing ? String(existing.id) : randomUUID()
  const displayName = name.trim().slice(0, 80) || (existing?.name ? String(existing.name) : email.split('@')[0])
  const configuredAdmin = normalizeEmail(process.env.ASSAMICA_ADMIN_EMAIL)
  const role = configuredAdmin && configuredAdmin === email ? 'admin' : existing?.role === 'admin' ? 'admin' : 'customer'
  if (existing) db.prepare('UPDATE users SET name=?,role=?,lastLogin=? WHERE id=?').run(displayName, role, now, id)
  else db.prepare('INSERT INTO users(id,email,name,role,created,lastLogin) VALUES(?,?,?,?,?,?)').run(id, email, displayName, role, now, now)
  const token = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions(tokenHash,userId,expires,created) VALUES(?,?,?,?)').run(digest(token), id, now + SESSION_TTL, now)
  return { token, user: { id, email, name: displayName, role } }
}

export function sessionUser(req: Request): AuthUser | null {
  const token = cookieValue(req, SESSION_COOKIE)
  if (!token) return null
  const db = openStore()
  try {
    initAuth(db)
    const row: any = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.userId WHERE s.tokenHash=? AND s.expires>?').get(digest(token), Date.now())
    return row ? user(row) : null
  } finally { db.close() }
}

export function revokeSession(req: Request) {
  const token = cookieValue(req, SESSION_COOKIE)
  if (!token) return
  const db = openStore()
  try { initAuth(db); db.prepare('DELETE FROM sessions WHERE tokenHash=?').run(digest(token)) } finally { db.close() }
}

export function adminUser(req: Request) {
  return sessionUser(req)?.role === 'admin'
}

export function wechatConfigured() {
  return Boolean(process.env.WECHAT_APP_ID && process.env.WECHAT_APP_SECRET && process.env.WECHAT_REDIRECT_URI)
}

export function wechatAuthorizeUrl(state: string) {
  const params = new URLSearchParams({ appid: process.env.WECHAT_APP_ID || '', redirect_uri: process.env.WECHAT_REDIRECT_URI || '', response_type: 'code', scope: 'snsapi_login', state })
  return 'https://open.weixin.qq.com/connect/qrconnect?' + params + '#wechat_redirect'
}

export function wechatState() {
  return randomBytes(24).toString('base64url')
}

export async function signInWithWechat(db: DatabaseSync, code: string) {
  if (!wechatConfigured()) return null
  const tokenRes = await fetch('https://api.weixin.qq.com/sns/oauth2/access_token?' + new URLSearchParams({ appid: process.env.WECHAT_APP_ID!, secret: process.env.WECHAT_APP_SECRET!, code, grant_type: 'authorization_code' }))
  const token = await tokenRes.json() as { access_token?: string; openid?: string }
  if (!token.access_token || !token.openid) return null
  const infoRes = await fetch('https://api.weixin.qq.com/sns/userinfo?' + new URLSearchParams({ access_token: token.access_token, openid: token.openid, lang: 'zh_CN' }))
  const info = await infoRes.json() as { nickname?: string; unionid?: string; openid?: string }
  const openId = info.unionid || info.openid || token.openid
  const now = Date.now()
  const existing: any = db.prepare('SELECT * FROM users WHERE wechatOpenId=?').get(openId)
  const id = existing ? String(existing.id) : randomUUID()
  const displayName = String(info.nickname || existing?.name || '微信用户').slice(0, 80)
  if (existing) db.prepare('UPDATE users SET name=?,lastLogin=? WHERE id=?').run(displayName, now, id)
  else db.prepare('INSERT INTO users(id,name,role,wechatOpenId,created,lastLogin) VALUES(?,?,?,?,?,?)').run(id, displayName, 'customer', openId, now, now)
  const raw = randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions(tokenHash,userId,expires,created) VALUES(?,?,?,?)').run(digest(raw), id, now + SESSION_TTL, now)
  return { token: raw, user: { id, email: existing?.email ? String(existing.email) : null, name: displayName, role: 'customer' as const } }
}
