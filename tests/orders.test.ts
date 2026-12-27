import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { active, configSchema, edition, initial, quote, letter } from '../lib/catalog.ts'
import { purchaseEmail } from '../server/purchaseEmail.ts'
import { openStore, place } from '../server/orders.ts'
import { draftMail, message, renderProofs } from '../server/proofs.ts'

test('旧方案落款沿用宋体，独立字体随配置保存并应用到校样与采购邮件', () => {
  const config = active(initial())
  config.gift = null
  const estimate = quote(config)
  const proof = () => renderProofs(config, estimate.lot).inner
  const legacy = proof()
  config.inner.signFont = 1
  assert.ok(legacy.equals(proof()))
  config.inner.layout = { signHorizontal: false }
  assert.ok(legacy.equals(proof()))
  config.inner.signFont = 0
  const vertical = proof()
  assert.ok(!legacy.equals(vertical))
  config.inner.layout.signHorizontal = true
  assert.ok(!vertical.equals(proof()))
  const saved = configSchema.parse(JSON.parse(JSON.stringify(config)))
  assert.equal(saved.inner.signFont, 0)
  assert.equal(saved.inner.layout?.signHorizontal, true)
  const contact = { name: '测试', address: 'buyer@example.org', date: '', note: '' }
  assert.match(letter(saved, contact), /落款毛笔楷书横排/)
  assert.match(
    purchaseEmail('AS-00000000-0000', { request: { config: saved, contact }, estimate }, 1),
    /落款毛笔楷书/,
  )
})

test('采购邮件分列展示金额，原样保留客户文字和换行，隐藏空落款', () => {
  const config = active({ ...initial(), form: 'loose' })
  // Existing orders and shared designs predate the sachet selector.
  delete config.sachet
  config.gift = null
  config.inner.sign = ''
  const contact = {
    name: '茶 & 叶',
    address: 'buyer@example.com',
    date: '2027-03-10',
    note: '先打样\r\n<特别说明>',
  }
  const html = purchaseEmail('AS-00000000-0000', { request: { config, contact }, estimate: quote(config) }, 1)
  for (const part of [
    '添茶',
    '茶 &amp; 叶',
    '先打样<br>&lt;特别说明&gt;',
    '2027-03-10',
    '不配礼盒',
    '1 份附件',
    '题字「云山藏韵」',
  ])
    assert.ok(html.includes(part))
  assert.doesNotMatch(html, /落款|<特别说明>/)
  assert.match(html, /散茶 · 生茶<\/td>.*¥39<\/td>.*20<\/td>.*¥780<\/td>/)
})
test('20 套计价、无盒、跨档和两套独立文案', () => {
  const d = initial()
  assert.equal(quote(active(d)).total, 298000)
  d.cake.boxed = false
  assert.equal(quote(active(d)).total, 254000)
  d.cake.inner.title = '饼面'
  d.form = 'loose'
  assert.equal(active(d).inner.title, '云山藏韵')
  assert.equal(quote(active(d)).total, 171000)
  d.loose.sachet = undefined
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
    { inner: { ...c.inner, signFont: 3 } },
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
    assert.match(mail, /multipart\/alternative/)
    assert.match(mail, /text\/plain; charset=utf-8/i)
    assert.match(mail, /text\/html; charset=utf-8/i)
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
