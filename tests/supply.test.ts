import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { active, initial, quote, defaultCatalog as book } from '../lib/catalog.ts'
import { adjust, compact, deliverySchema, type Supply } from '../lib/supply.ts'
import { schedule, evaluate } from '../server/supply.ts'
import { openStore, place } from '../server/orders.ts'
import { GET, PUT } from '../app/api/admin/supply/route.ts'
import { POST } from '../app/api/delivery/route.ts'
import { purchaseEmail } from '../server/purchaseEmail.ts'

function factory(): Supply {
  return {
    edition: book.edition,
    revision: 1,
    settings: {
      cakeRate: 20,
      looseRate: 100,
      queue: 1,
      sample: 2,
      setup: 2,
      box: 1,
      foil: 2,
      shipping: 2,
      wrap: 2000,
      pouch: 2000,
      single: 500,
      double: 500,
      looseBox: 500,
      tea: Object.fromEntries(book.lots.map((l) => [l.id, 100000])),
    },
  }
}
const start = '2028-02-20'
test('D12 交期测算要求约定看样日早于期望到货日，同日到货不成立', () => {
  const demand = { config: compact(active(initial())), sample: true, edition: book.edition }
  assert.equal(deliverySchema.safeParse({ ...demand, date: '2028-03-02', reviewDate: '2028-03-02' }).success, false)
  assert.equal(deliverySchema.safeParse({ ...demand, date: '2028-03-02', reviewDate: '2028-03-01' }).success, true)
  assert.equal(deliverySchema.safeParse({ ...demand, date: '', reviewDate: '2028-03-02' }).success, true)
  assert.equal(deliverySchema.safeParse({ ...demand, date: '2028-03-02', reviewDate: '2028-03-02', sample: false }).success, false)
})
test('D12 约定看样日在打样完成之后，生产需等到看样再安排', () => {
  const s = factory()
  const demand = { config: compact(active(initial())), date: '2028-03-02', sample: true, edition: s.edition }
  const normal = evaluate(book, s, demand, start)
  const delayed = evaluate(book, s, { ...demand, reviewDate: '2028-02-28' }, start)
  assert.equal(delayed.stages.find((v) => v.name === '等待约定看样')?.days, 5)
  assert.equal(delayed.days, normal.days! + 5)
  assert.ok(delayed.late > 0)
})
test('自然日跨闰日，交期当天可到，打样、批量生产和烫金分别计时', () => {
  const s = factory(),
    d = initial()
  d.cake.box.foil = true
  d.cake.inner.foil = true
  const eta = schedule(book, s, active(d), '2028-02-29', false, start)
  assert.equal(eta.eta, '2028-02-29')
  assert.equal(eta.late, 0)
  d.quantity++
  const later = schedule(book, s, active(d), '2028-02-29', true, start)
  assert.equal(later.eta, '2028-03-03')
  assert.equal(later.late, 3)
})
test('双饼共用或分开扣算茶料，替换第二饼且保留原设计，报价一致', () => {
  const s = factory(),
    d = initial()
  d.cake.pair = true
  d.cake.independent = true
  d.cake.secondArt = { ...d.cake.inner, title: '乙', foil: true }
  s.settings.tea[d.lot] = 357 * 20
  assert.equal(schedule(book, s, active(d), '', false, start).eta, null)
  d.cake.second = book.lots[1].id
  assert.equal(schedule(book, s, active(d), '', false, start).days, 10)
  s.settings.tea[d.cake.second] = 7139
  const result = evaluate(
    book,
    s,
    { config: compact(active(d)), date: '', sample: false, edition: s.edition },
    start,
  )
  const swap = result.alternatives.find((a) => a.change.second)!
  assert.ok(swap)
  const changed = active(adjust(d, swap.change))
  assert.equal(changed.secondArt?.title, '乙')
  assert.equal(changed.lot, d.lot)
  assert.equal(quote(changed).second?.process, book.lots[1].process)
  assert.equal(quote(changed).total, swap.total)
  assert.equal(schedule(book, s, changed, '', false, start).eta, swap.eta)
  assert.equal(result.eta, null)
})
test('散茶按包核算克数、袋子、产能，优先保留盒数，库存不足不报到货日', () => {
  const s = factory(),
    d = initial()
  d.form = 'loose'
  d.loose.sachet = { grams: 7, perBox: 10 }
  s.settings.tea[d.lot] = 1400
  assert.equal(schedule(book, s, active(d), '', false, start).days, 8)
  s.settings.pouch = 199
  const a = evaluate(
    book,
    s,
    { config: active(d), date: '2028-02-27', sample: false, edition: s.edition },
    start,
  )
  assert.equal(a.eta, null)
  assert.match(a.issues[0], /散茶袋/)
  assert.equal(a.alternatives[0].change.perBox, 5)
  assert.equal(a.alternatives[1].change.quantity, 10)
  s.settings.looseRate = 0
  const paused = evaluate(book, s, { config: active(d), date: '', sample: false, edition: s.edition }, start)
  assert.equal(paused.alternatives.length, 0)
  assert.match(paused.issues.join(''), /暂停/)
})
test('保留打样要求，改工艺可以按期，无可行日期时如实标晚', () => {
  const s = factory(),
    d = initial()
  d.cake.inner.foil = true
  const demand = { config: active(d), date: '2028-02-29', sample: true, edition: s.edition }
  const r = evaluate(book, s, demand, start)
  assert.equal(r.late, 2)
  assert.equal(r.alternatives[0].change.plain, true)
  assert.equal(r.alternatives[0].late, 0)
  const impossible = evaluate(book, s, { ...demand, date: start }, start)
  assert.ok(impossible.alternatives.length)
  assert.ok(impossible.alternatives.every((a) => a.late > 0))
  delete s.settings.tea[d.lot]
  assert.match(schedule(book, s, active(d), '', false, start).issues[0], /未录入/)
})
test('取消礼盒即可满足交期时不重复建议减量，应用换批次保留同款双饼', () => {
  const s = factory()
  const d = initial()
  const demand = { config: active(d), date: '2028-02-26', sample: false, edition: s.edition }
  const result = evaluate(book, s, demand, start)
  assert.deepEqual(result.alternatives.map((a) => a.change), [{ unbox: true }])
  d.cake.pair = true
  d.cake.second = d.lot
  s.settings.tea[d.lot] = 0
  const swap = evaluate(book, s, { ...demand, config: active(d), date: '' }, start).alternatives[0]
  const changed = active(adjust(d, swap.change))
  assert.equal(changed.second, undefined)
  assert.equal(changed.pair, true)
  assert.equal(quote(changed).total, swap.total)
})

test('后台鉴权、配置校验、并发保护、报价复核与询价快照', async (t) => {
  const prev = process.env,
    dir = mkdtempSync(join(tmpdir(), 'assamica-supply-'))
  process.env = { ...prev, ASSAMICA_DATA_DIR: dir, ASSAMICA_ADMIN_KEY: 'test-admin' }
  t.after(() => {
    process.env = prev
    rmSync(dir, { recursive: true, force: true })
  })
  function req(method: string, body?: unknown, auth = true) {
    return new Request('http://localhost/api/' + (method === 'POST' ? 'delivery' : 'admin/supply'), {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: 'Bearer test-admin' } : {}),
      },
      body: JSON.stringify(body),
    })
  }
  assert.equal((await GET(req('GET', undefined, false))).status, 401)
  assert.equal((await PUT(req('PUT', factory(), false))).status, 401)
  const s: Supply = await (await GET(req('GET'))).json()
  assert.equal(s.revision, 0)
  s.settings.cakeRate = -1
  assert.equal((await PUT(req('PUT', s))).status, 422)
  s.settings.cakeRate = 80
  s.settings.single = 0
  assert.equal((await PUT(req('PUT', s))).status, 200)
  assert.equal((await PUT(req('PUT', s))).status, 409)
  const config = active(initial())
  const res = await POST(req('POST', { config, edition: s.edition, date: '', sample: true }, false))
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.demo, false)
  assert.equal(data.settings, undefined)
  assert.match(data.issues[0], /单饼礼盒/)
  const input = {
    config,
    edition: s.edition,
    expectedFen: quote(config).total,
    key: randomUUID(),
    confirmed: true,
    contact: { name: '测试', address: 'tea@example.com', date: '', sample: true, note: '' },
    supplyRevision: 0,
  }
  const db = openStore(dir)
  try {
    assert.equal(place(db, input).code, 409)
    input.supplyRevision = 1
    assert.equal(place(db, input).code, 201)
    assert.equal(place(db, input).code, 200)
    const row = db.prepare('SELECT snapshot,body FROM orders JOIN mail USING(id)').get()!
    const saved = JSON.parse(String(row.snapshot))
    assert.equal(saved.delivery.eta, null)
    assert.match(String(row.body), /含打样.*单饼礼盒不足/)
    assert.match(purchaseEmail('1', saved, 0), /单饼礼盒不足/)
  } finally {
    db.close()
  }
})
