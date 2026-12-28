import { message } from '../server/proofs.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore, place } from '../server/orders.ts'
import { current, publish, revisions } from '../server/catalog.ts'
import { initial, active, quote, letter, published, defaultCatalog } from '../lib/catalog.ts'

test('烫金按实际启用面数计价，去盒后删除对应工艺及制版费', () => {
  const d = initial()
  d.cake.inner.foil = true
  assert.equal(quote(active(d)).total, 302000)
  d.cake.box.foil = true
  assert.equal(quote(active(d)).total, 306000)
  d.cake.boxed = false
  assert.equal(quote(active(d)).total, 258000)
  const custom = {
    ...defaultCatalog,
    fees: { ...defaultCatalog.fees, threshold: 20, percent: 90, foil: 150 },
  }
  assert.equal(quote(active(d), custom).total, 233000)
})
test('版本冲突、非法价格、重复批次和删除既有编号均不产生发布记录', () => {
  const path = mkdtempSync(join(tmpdir(), 'assamica-price-'))
  const db = openStore(path)
  try {
    const book = current(db)
    const editor = current(db)
    for (const patch of [
      { fees: { ...book.fees, foil: -1 } },
      { lots: book.lots.slice(1) },
      { lots: [...book.lots, { ...book.lots[0], id: 'LOT-COPY' }] },
    ]) {
      assert.equal(publish(db, { ...book, ...patch }).code, 422)
    }
    book.lots[0].enabled = false
    assert.equal(publish(db, book).code, 200)
    assert.equal(publish(db, editor).code, 409)
    assert.equal(published(current(db)).lots.length, 35)
    assert.equal(db.prepare('SELECT count(*) AS n FROM catalogs').get()?.n, 2)
  } finally {
    db.close()
    rmSync(path, { recursive: true, force: true })
  }
})
test('动态新批次、分取整、邮件快照、下架、旧单重试一致', () => {
  const path = mkdtempSync(join(tmpdir(), 'assamica-quote-'))
  const db = openStore(path)
  try {
    const original = current(db)
    const newLot = { ...original.lots[0], id: 'LOT-NEW', origin: '南糯山', cake: 12550 }
    original.lots.unshift(newLot)
    original.fees.gift = 2400
    original.fees.setup = 3500
    original.fees.cake = 500
    assert.equal(publish(db, original).code, 200)
    const version = current(db)
    const config = active(initial(version))
    config.quantity = 100
    config.inner.foil = true
    const estimate = quote(config, version)
    assert.equal(estimate.lines[0].unit, 11923)
    assert.equal(estimate.total, 1509300)
    const contact = { name: '测试', address: 'sample@example.com', note: '', date: '' }
    const request = {
      config,
      contact,
      key: randomUUID(),
      expectedFen: estimate.total,
      confirmed: true,
      edition: version.edition,
    }
    assert.equal(place(db, { ...request, edition: original.edition }).code, 409)
    assert.equal(place(db, request).code, 201)
    const oldBody = letter(config, contact, version)
    assert.match(oldBody, /南糯山/)
    assert.match(oldBody, /标题烫金/)
    version.lots[0].enabled = false
    assert.equal(publish(db, version).code, 200)
    assert.equal(place(db, { ...request, key: randomUUID(), edition: current(db).edition }).code, 409)
    assert.equal(place(db, request).code, 200)
    assert.equal(db.prepare('SELECT body FROM mail').get()?.body, oldBody)
    const saved = message(db, String(db.prepare('SELECT id FROM mail').get()!.id))
    assert.ok(saved.html?.includes('南糯山') && saved.html.includes('¥15,093'))
  } finally {
    db.close()
    rmSync(path, { recursive: true, force: true })
  }
})
test('发布记录按版本倒序返回每版在售统计', () => {
  const path = mkdtempSync(join(tmpdir(), 'assamica-history-'))
  const db = openStore(path)
  try {
    const book = current(db)
    assert.equal(revisions(db).length, 1)
    book.lots[0].enabled = false
    book.lots[1].cake = 13100
    assert.equal(publish(db, book).code, 200)
    const list = revisions(db)
    assert.equal(list.length, 2)
    assert.deepEqual(
      { edition: list[0].edition, enabled: list[0].enabled, lots: list[0].lots },
      { edition: 'v2', enabled: 35, lots: 36 },
    )
    assert.equal(list[1].edition, 'demo-v1')
    assert.equal(list[1].enabled, 36)
    assert.ok(list[0].created >= list[1].created)
  } finally {
    db.close()
    rmSync(path, { recursive: true, force: true })
  }
})
