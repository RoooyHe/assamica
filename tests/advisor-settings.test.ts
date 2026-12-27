import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GET, POST, PUT } from '../app/api/admin/advisor/route.ts'
import { POST as ask } from '../app/api/advisor/route.ts'
import { openStore } from '../server/orders.ts'
import { endpoint } from '../server/advisorSettings.ts'

const form = {
  url: 'https://example.com/v1',
  model: 'tea-test',
  key: 'model-test-token',
  enabled: true,
  clearKey: false,
  revision: 0,
}
function request(method: string, body?: unknown, authorized = true) {
  return new Request('http://localhost/api/admin/advisor', {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(authorized ? { Authorization: 'Bearer test-admin' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

test('地址兼容基础路径和完整接口，拒绝远程明文或含凭据的 URL', () => {
  assert.equal(endpoint('https://example.com'), 'https://example.com/v1/chat/completions')
  assert.equal(endpoint('http://127.0.0.1:9090/api/v1/'), 'http://127.0.0.1:9090/api/v1/chat/completions')
  assert.equal(
    endpoint('https://example.com/path/chat/completions'),
    'https://example.com/path/chat/completions',
  )
  for (const url of [
    'not a url',
    'http://example.com',
    'https://user:passwd@example.com',
    'https://example.com?key=abc',
  ])
    assert.throws(() => endpoint(url))
})

test('仅厂家可测试及保存模型，测试不发布，保存后实际调用使用新配置且密钥不回显', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-settings-'))
  const prev = process.env
  process.env = {
    ...prev,
    ASSAMICA_DATA_DIR: dir,
    ASSAMICA_ADMIN_KEY: 'test-admin',
    ASSAMICA_AI_URL: '',
    ASSAMICA_AI_MODEL: '',
    ASSAMICA_AI_KEY: '',
  }
  t.after(() => {
    process.env = prev
    rmSync(dir, { recursive: true, force: true })
  })
  const read = async () => (await GET(request('GET'))).json()
  for (const [method, fn] of [
    ['GET', GET],
    ['PUT', PUT],
    ['POST', POST],
  ] as const)
    assert.equal((await fn(request(method, method === 'GET' ? undefined : form, false))).status, 401)
  let failure = false
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://example.com/v1/chat/completions')
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + form.key)
    assert.equal(JSON.parse(String(init.body)).model, 'tea-test')
    return failure
      ? new Response(form.key, { status: 401 })
      : Response.json({ choices: [{ message: { content: '{"quantity":100}' } }] })
  })
  const probe = await POST(request('POST', form))
  assert.equal(probe.status, 200)
  assert.equal((await read()).revision, 0)
  const res = await PUT(request('PUT', form))
  assert.equal(res.status, 200)
  assert.equal((await res.text()).includes(form.key), false)
  const saved = await read()
  assert.deepEqual(saved, {
    url: 'https://example.com/v1/chat/completions',
    model: 'tea-test',
    enabled: true,
    hasKey: true,
    revision: 1,
  })
  const db = openStore(dir)
  try {
    assert.ok(!String(db.prepare('SELECT secret FROM advisorSettings').get()!.secret).includes(form.key))
  } finally {
    db.close()
  }
  const dialog = () =>
    ask(request('POST', { message: '来一百盒', question: '', current: '', options: [] }, false))
  assert.deepEqual(await (await dialog()).json(), { quantity: 100 })
  const keep = { ...form, key: '', revision: 1 }
  assert.equal((await POST(request('POST', keep))).status, 200)
  assert.equal((await POST(request('POST', { ...keep, url: 'https://other.example.com/v1' }))).status, 422)
  assert.equal(fetchMock.mock.callCount(), 3)
  failure = true
  const rejected = await POST(request('POST', keep))
  assert.equal(rejected.status, 502)
  const error = await rejected.text()
  assert.match(error, /401/)
  assert.equal(error.includes(form.key), false)
  assert.equal((await PUT(request('PUT', { ...keep, model: 'other', enabled: false }))).status, 200)
  assert.equal((await read()).hasKey, true)
  assert.equal((await dialog()).status, 503)
  assert.equal((await PUT(request('PUT', keep))).status, 422)
  assert.equal((await PUT(request('PUT', { ...keep, revision: 2, clearKey: true }))).status, 200)
  assert.equal((await read()).hasKey, false)
})
