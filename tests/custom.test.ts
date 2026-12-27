import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { active, configSchema, defaultCatalog, initial, quote, letter } from '../lib/catalog.ts'
import { placement } from '../lib/placement.ts'
import { openStore, place } from '../server/orders.ts'
import { summaries, detail, record } from '../server/followup.ts'
import { draftMail, message } from '../server/proofs.ts'

function pairConfig() {
  const draft = initial()
  draft.cake.pair = true
  return active(draft)
}
test('混装双饼单独计价并校验批次', () => {
  const c = pairConfig()
  const other = defaultCatalog.lots[3]
  c.second = other.id
  const result = quote(c)
  assert.equal(result.total, 572000 + 20 * (other.cake - defaultCatalog.lots[0].cake))
  assert.equal(result.units, 40)
  assert.ok(letter(c, contact).includes(other.id))
  assert.equal(configSchema.safeParse({ ...c, pair: false }).success, false)
  assert.throws(() => quote({ ...c, second: 'LOT-MISSING' }))
})

const contact = { name: '跟单测试', address: 'demo@example.com', date: '', note: '' }
test('双饼装依照套数折扣，茶与棉纸按饼，烫金按印次，制版按设计', () => {
  const c = pairConfig()
  assert.equal(quote(c).total, 572000)
  assert.deepEqual(
    quote(c).lines.map((l) => l.count),
    [40, 40, 20, 2],
  )
  c.inner.foil = true
  c.gift!.foil = true
  assert.equal(quote(c).total, 584000)
  assert.equal(quote(c).lines[3].count, 60)
  assert.match(letter(c, contact), /每盒 2 饼 · 共 40 饼 · 净重 14280 g/)
  c.quantity = 50
  assert.equal(quote(c).lines[0].unit, 12000)
  c.quantity = 100
  assert.equal(quote(c).lines[0].unit, 11400)
  assert.equal(configSchema.safeParse({ ...c, form: 'loose' }).success, false)
  assert.equal(configSchema.safeParse({ ...c, gift: null }).success, false)
})
test('独立设计按三面制版，烫金单独计数，取消双饼不带出第二张稿', () => {
  const d = initial()
  Object.assign(d.cake, {
    pair: true,
    independent: true,
    secondArt: { ...d.cake.inner, pattern: 3, foil: true, title: '竹露清和' },
  })
  const c = active(d)
  assert.equal(quote(c).total, 584000)
  assert.deepEqual(
    quote(c).lines.map((l) => l.count),
    [40, 40, 20, 20, 3],
  )
  assert(!configSchema.safeParse({ ...c, pair: false }).success)
  d.cake.boxed = false
  assert(!active(d).secondArt)
  d.cake.boxed = true
  d.cake.independent = false
  assert.equal(quote(active(d)).total, 572000)
})

test('混装独立设计的三张校样与报价同步保存在采购单和邮件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-duo-'))
  const db = openStore(dir)
  try {
    const c = pairConfig()
    c.second = defaultCatalog.lots[3].id
    c.secondArt = { ...c.inner, title: '竹露清和', pattern: 3, color: 1 }
    const input = {
      config: c,
      contact,
      expectedFen: quote(c).total,
      edition: defaultCatalog.edition,
      key: randomUUID(),
      confirmed: true,
    }
    assert.equal(place(db, { ...input, expectedFen: input.expectedFen - 8000 }).code, 409)
    const id = String(place(db, input).id)
    const order = detail(db, id)!
    assert.equal(order.images.length, 3)
    assert.equal(order.total, input.expectedFen)
    assert.match(order.body, /第二饼棉纸.*竹露清和/)
    assert(!order.body.includes('共用棉纸'))
    const { attachments: files, html } = message(db, id)
    assert.ok(html && html.includes('第二饼棉纸') && html.includes('竹露清和'))
    assert.ok(html.includes(c.second) && html.includes('3 份附件'))
    assert.ok(!html.includes('共用棉纸'))
    assert.equal(files.length, 3)
    assert.match(files[2].filename, /second.jpg/)
    assert(!files[2].content.equals(files[0].content))
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('限制图像像素和坐标，圆形纸面四角在安全区内', () => {
  const c = pairConfig()
  for (const logo of [
    { w: 1, h: 1, pixels: 'AAAA' },
    { w: 321, h: 1, pixels: '!!!!' },
    { w: 1, h: 1, pixels: 'https://bad' },
  ]) {
    assert.equal(configSchema.safeParse({ ...c, inner: { ...c.inner, logo } }).success, false)
  }
  c.inner.layout = { title: { x: 1, y: 0, scale: 1.6 } }
  const { x, y, width, height } = placement('cake', c.inner, 'title')
  assert(Math.hypot(Math.abs(x - 600) + width / 2, Math.abs(y - 600) + height / 2) <= 513)
  c.inner.layout.title!.x = -0.5
  assert.equal(configSchema.safeParse(c).success, false)
})
test('Logo 写入服务器校样；跟进状态和内部备注不修改采购单、校样或邮件', async () => {
  const path = mkdtempSync(join(tmpdir(), 'assamica-tracking-'))
  const db = openStore(path)
  try {
    const config = pairConfig()
    const art = {
      ...config.inner,
      logo: { w: 1, h: 1, pixels: Buffer.from([255, 0, 0, 255]).toString('base64') },
      layout: { logo: { x: 0.5, y: 0.15, scale: 1 }, horizontal: true },
    }
    config.inner = art
    config.gift = art
    const input = {
      config,
      contact,
      expectedFen: quote(config).total,
      edition: defaultCatalog.edition,
      key: randomUUID(),
      confirmed: true,
    }
    const purchase = place(db, input)
    assert.equal(purchase.code, 201)
    const id = String(purchase.id)
    assert.equal(summaries(db, '跟单', '待跟进').rows[0].units, 40)
    assert.equal(summaries(db, '不存在').total, 0)
    const before = message(db, id)
    for (const [i, attachment] of before.attachments.entries()) {
      const image = await loadImage(attachment.content)
      assert.equal(image.width, i ? 2280 : 1200)
      const ctx = createCanvas(image.width, image.height).getContext('2d')
      ctx.drawImage(image, 0, 0)
      const rgba = ctx.getImageData(image.width / 2, 180, 1, 1).data
      assert(rgba[0] > 200 && rgba[1] < 50)
    }
    const command = { id, state: '跟进中', revision: 0, memo: '内部跟单信息' }
    assert.equal(record(db, command).code, 200)
    assert.equal(record(db, command).code, 409)
    assert.equal(record(db, { ...command, revision: 1, state: '未知' }).code, 422)
    assert.equal(summaries(db, '', '待跟进').total, 0)
    assert.equal(record(db, { ...command, revision: 1, state: '已确认', memo: '' }).code, 200)
    const order = detail(db, id)!
    assert.equal(order.history.length, 2)
    assert.equal(order.history[1].memo, command.memo)
    assert.equal(order.state, '已确认')
    assert.equal(order.images.length, 2)
    assert.equal(order.body.includes(command.memo), false)
    assert.deepEqual(message(db, id), before)
    assert.match(Buffer.from(await draftMail(db, id), 'base64').toString(), /box.jpg/)
    assert.equal(place(db, input).code, 200)
  } finally {
    db.close()
    rmSync(path, { recursive: true, force: true })
  }
})
