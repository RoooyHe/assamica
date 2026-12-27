import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { active, configSchema, edition, initial, quote, letter } from '../lib/catalog.ts'
import { openStore, place } from '../server/orders.ts'
import { draftMail, message } from '../server/proofs.ts'

test('20 套计价、无盒、跨档和两套独立文案', () => {
  const d = initial()
  assert.equal(quote(active(d)).total, 298000)
  d.cake.boxed = false
  assert.equal(quote(active(d)).total, 254000)
  d.cake.inner.title = '饼面'
  d.form = 'loose'
  assert.equal(active(d).inner.title, '云山藏韵')
  assert.equal(quote(active(d)).total, 138000)
  d.form = 'cake'
  assert.equal(active(d).inner.title, '饼面')
  d.quantity = 100
  assert.equal(quote(active(d)).total, 1178000)
})
test('拒绝无效配置、额外字段和未登记批次', () => {
  const c = active(initial())
  for (const change of [
    { quantity: 9 },
    { quantity: 501 },
    { quantity: 10.5 },
    { lot: 'none' },
    { total: 0 },
    { recipient: 'other@example.org' },
    { inner: { ...c.inner, title: ' ' } },
  ]) {
    assert.equal(configSchema.safeParse({ ...c, ...change }).success, false)
  }
})
test('事务保存邮件和订单，重复请求返回原单，金额和联系方式由服务端校验', async () => {
  const path = mkdtempSync(join(tmpdir(), 'assamica-'))
  const db = openStore(path)
  try {
    const config = active(initial()),
      contact = { name: '测试', address: 'buyer@example.org', date: '', note: '先打样' }
    const request = { config, contact, key: randomUUID(), expectedFen: 298000, confirmed: true, edition }
    assert.equal(place(db, { ...request, contact: { ...contact, address: '?' } }).code, 422)
    assert.equal(place(db, { ...request, expectedFen: 1 }).code, 409)
    assert.equal(place(db, { ...request, confirmed: false }).code, 422)
    const a = place(db, request),
      b = place(db, request)
    assert.equal(a.code, 201)
    assert.equal(a.id, b.id)
    assert.equal(b.code, 200)
    assert.equal(place(db, { ...request, contact: { ...contact, note: '变更' } }).code, 409)
    assert.equal(db.prepare('SELECT * FROM orders').all().length, 1)
    assert.equal(db.prepare('SELECT * FROM mail').all().length, 1)
    assert.equal(db.prepare('SELECT body FROM mail').get()?.body, letter(config, contact))
    assert.equal(message(db, String(a.id)).attachments.length, 2)
    const mail = Buffer.from(await draftMail(db, String(a.id)), 'base64').toString()
    assert.match(mail, /X-Unsent: 1/)
    assert.match(mail, /box.jpg/)
    assert.match(mail, /inner.jpg/)
    db.exec("CREATE TRIGGER reject BEFORE INSERT ON mail BEGIN SELECT RAISE(ABORT,'mail error'); END")
    assert.throws(() => place(db, { ...request, key: randomUUID() }), /mail error/)
    assert.equal(db.prepare('SELECT * FROM orders').all().length, 1)
    assert.equal(db.prepare('SELECT * FROM proofs').all().length, 1)
  } finally {
    db.close()
    rmSync(path, { recursive: true, force: true })
  }
})
