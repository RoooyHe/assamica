import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { openStore } from './orders.ts'

export type ModelConfig = { url: string; model: string; key: string }
type Stored = { url: string; model: string; secret: string; enabled: boolean; revision: number }
export class SettingsError extends Error {}

export function endpoint(raw: string) {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new SettingsError('请填写完整的 API 地址。')
  }
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    throw new SettingsError('请使用 HTTPS 地址，本机模型可使用 HTTP。')
  if (url.username || url.password || url.search || url.hash)
    throw new SettingsError('API 地址不能包含账号、密码、查询参数或片段，请在密钥栏填写凭据。')
  const path = url.pathname.replace(/\/+$/, '')
  if (!path) url.pathname = '/v1/chat/completions'
  else if (/\/v\d+(?:beta\d*)?$/i.test(path)) url.pathname = path + '/chat/completions'
  return url.href
}

const inputSchema = z
  .object({
    url: z.string().trim().max(1500),
    model: z
      .string()
      .trim()
      .max(200)
      .regex(/^[^\r\n]*$/),
    key: z
      .string()
      .trim()
      .max(4096)
      .regex(/^[\x21-\x7e]*$/),
    clearKey: z.boolean(),
    enabled: z.boolean(),
    revision: z.number().int().nonnegative(),
  })
  .strict()

function read(db: DatabaseSync): Stored {
  const row = db.prepare('SELECT * FROM advisorSettings WHERE id=1').get()
  if (row)
    return {
      url: String(row.url),
      model: String(row.model),
      secret: String(row.secret),
      enabled: !!row.enabled,
      revision: Number(row.revision),
    }
  const url = process.env.ASSAMICA_AI_URL?.trim() || '',
    model = process.env.ASSAMICA_AI_MODEL?.trim() || ''
  return {
    url,
    model,
    secret: process.env.ASSAMICA_AI_KEY?.trim() || '',
    enabled: !!(url && model),
    revision: 0,
  }
}

function summary({ url, model, secret, enabled, revision }: Stored) {
  return { url, model, hasKey: !!secret, enabled, revision }
}

export function advisorEnabled(db: DatabaseSync) {
  return read(db).enabled
}

// Keep the wrapping key outside SQLite so a database-only export contains no usable API credential.
function wrappingKey(create = false) {
  const path = join(process.env.ASSAMICA_DATA_DIR || join(process.cwd(), 'data'), '.advisor-key')
  if (create) {
    try {
      writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
  return readFileSync(path)
}
function seal(key: string, url: string) {
  if (!key) return ''
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', wrappingKey(true), nonce)
  cipher.setAAD(Buffer.from(url))
  const encrypted = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64')
}
function reveal(s: Stored) {
  if (!s.secret || !s.revision) return s.secret
  const bytes = Buffer.from(s.secret, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', wrappingKey(), bytes.subarray(0, 12))
  decipher.setAAD(Buffer.from(s.url))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
}

function withStore<T>(operation: (db: DatabaseSync, stored: Stored) => T): T {
  const db = openStore()
  try {
    return operation(db, read(db))
  } finally {
    db.close()
  }
}
export function getSettings() {
  return withStore((_, s) => summary(s))
}
export function activeModel(): ModelConfig | null {
  return withStore((_, s) => (s.enabled ? { url: endpoint(s.url), model: s.model, key: reveal(s) } : null))
}

function resolve(stored: Stored, body: unknown, testing: boolean) {
  const parsed = inputSchema.safeParse(body)
  if (!parsed.success) throw new SettingsError('请检查地址、模型名称与密钥格式，密钥中不能含空格。')
  const input = parsed.data
  if (stored.revision !== input.revision) throw new SettingsError('配置已更新，请重新加载后再试。')
  const url = input.url ? endpoint(input.url) : ''
  if ((testing || input.enabled) && (!url || !input.model))
    throw new SettingsError('请填写 API 地址和模型名称。')
  if (input.clearKey && input.key) throw new SettingsError('请取消清除密钥后再填写新密钥。')
  const keep = !!stored.secret && !input.clearKey && !input.key
  if (keep && (!stored.url || url !== endpoint(stored.url)))
    throw new SettingsError('更换 API 地址时请重新输入密钥，或勾选清除原密钥。')
  return { url, model: input.model, key: keep ? reveal(stored) : input.key, enabled: input.enabled }
}
export function testModelConfig(body: unknown): ModelConfig {
  return withStore((_, s) => resolve(s, body, true))
}
export function saveSettings(body: unknown) {
  return withStore((db, s) => {
    const { url, model, key, enabled } = resolve(s, body, false)
    const revision = s.revision + 1
    const secret = seal(key, url)
    const result = db
      .prepare(
        'INSERT INTO advisorSettings(id,url,model,secret,enabled,revision) VALUES(1,?,?,?,?,?) ' +
          'ON CONFLICT(id) DO UPDATE SET url=excluded.url,model=excluded.model,secret=excluded.secret,enabled=excluded.enabled,revision=excluded.revision WHERE advisorSettings.revision=?',
      )
      .run(url, model, secret, Number(enabled), revision, s.revision)
    if (!result.changes) throw new SettingsError('配置已更新，请重新加载后再试。')
    return summary({ url, model, secret, enabled, revision })
  })
}
