import assert from 'node:assert/strict'
import { test } from 'node:test'
import { POST } from '../app/api/advisor/route.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('模型只接收允许的上下文，拒绝非法请求和带有额外动作的模型输出', async (t) => {
  const req = (extra = {}) =>
    new Request('http://localhost/api/advisor', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: '来两百份',
        current: '饼茶',
        question: '需要多少份？',
        options: [],
        ...extra,
      }),
    })
  const env = process.env
  const dir = mkdtempSync(join(tmpdir(), 'assamica-model-'))
  process.env = {
    ...env,
    ASSAMICA_DATA_DIR: dir,
    ASSAMICA_AI_URL: 'http://localhost/mock',
    ASSAMICA_AI_MODEL: 'test',
    ASSAMICA_AI_KEY: 'demo',
  }
  t.after(() => {
    process.env = env
    rmSync(dir, { recursive: true, force: true })
  })
  let result: Record<string, unknown> = { quantity: 200 }
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'http://localhost/mock')
    const body = JSON.parse(String(init.body))
    assert.equal(body.model, 'test')
    assert.match(body.messages[0].content, /dScale/)
    assert.equal(JSON.parse(body.messages[1].content).message, '来两百份')
    return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] })
  })
  assert.equal((await POST(req({ contact: 'test' }))).status, 400)
  assert.equal((await POST(req({ message: '字'.repeat(501) }))).status, 400)
  assert.equal(mock.mock.callCount(), 0)
  assert.deepEqual(await (await POST(req())).json(), { quantity: 200 })
  result = { ...result, ...{ confirmed: true } }
  assert.equal((await POST(req())).status, 502)
  result = {
    layout: { horizontal: true, signHorizontal: false, title: { dScale: 10, dy: -5 } },
    surface: 'box',
    signFont: '毛笔楷书',
  }
  assert.deepEqual(await (await POST(req())).json(), result)
  result = { signFont: '未知字体' }
  assert.equal((await POST(req())).status, 502)
  result = { layout: { logo: { scale: 200 } } }
  assert.equal((await POST(req())).status, 502)
  delete process.env.ASSAMICA_AI_MODEL
  assert.equal((await POST(req())).status, 503)
})
