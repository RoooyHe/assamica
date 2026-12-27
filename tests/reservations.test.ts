import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { active, defaultCatalog as book, initial, quote, type Config } from '../lib/catalog.ts'
import { openStore, place } from '../server/orders.ts'
import { dashboard, detail, record, review } from '../server/followup.ts'
import { saveCosts, updateDefaults } from '../server/costs.ts'
import { progress } from '../server/customer.ts'
import { batch } from '../server/production.ts'
import { readSettings, readSupply, writeSupply, schedule, evaluate } from '../server/supply.ts'
import { conflict, day, ledger, reserved } from '../server/reservations.ts'
import { PUT } from '../app/api/admin/supply/route.ts'
import { POST } from '../app/api/delivery/route.ts'

function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-reserve-'))
  const db = openStore(dir)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  const supply = readSettings(db, book)
  function order(config: Config = active(initial()), sample = false) {
    const input = {
      config,
      contact: { name: '排产测试', address: 'tea@example.org', date: '', note: '', sample },
      expectedFen: quote(config).total,
      key: randomUUID(),
      edition: book.edition,
      confirmed: true,
    }
    const response = place(db, input)
    assert.equal(response.code, 201)
    return String(response.id)
  }
  function set(id: string, revision: number, state = '已确认', memo = '') {
    return record(db, { id, revision, state, memo })
  }
  return { db, dir, supply, order, set }
}

test('领料后记录茶料、包材损耗和补领，按成交额核算毛利并冻结预估成本', (t) => {
  const { db, supply, order, set } = setup(t)
  const tea = book.lots[0].id
  writeSupply(db, supply)
  updateDefaults(db, book, { [tea]: 10000, wrap: 100, single: 500, cake: 200 })
  const id = order()
  const action = (revision: number, action: string, quantity: number, material?: string) =>
    batch(db, { id, revision, action, quantity, ...(material ? { material } : {}), note: '损耗原因内部' })
      .code
  assert.equal(set(id, 0).code, 200)
  updateDefaults(db, book, { [tea]: 50000, wrap: 500 })
  const start = detail(db, id)!.costs!
  assert.equal(start.result.estimate, 87400)
  assert.equal(action(1, '损耗', 1, tea), 409)
  assert.equal(action(1, '领料', 20), 200)
  assert.equal(action(2, '损耗', 1, 'double'), 409)
  assert.equal(action(2, '损耗', 100, tea), 200)
  assert.equal(action(3, '损耗', 2, 'wrap'), 200)
  assert.equal(readSettings(db, book).settings.wrap, 1980)
  assert.equal(action(4, '完工', 19), 409)
  assert.equal(action(4, '完工', 18), 200)
  assert.equal(action(5, '损耗', 1, 'wrap'), 409)
  assert.equal(action(5, '补领', 101, tea), 409)
  assert.equal(action(5, '补领', 100, tea), 200)
  assert.equal(action(5, '补领', 100, tea), 409)
  assert.equal(action(6, '补领', 1, 'wrap'), 200)
  assert.equal(action(7, '完工', 2), 409)
  assert.equal(action(7, '补领', 1, 'wrap'), 200)
  assert.equal(action(8, '完工', 2), 200)
  assert.equal(action(9, '损耗', 1, tea), 409)
  const final = detail(db, id)!.costs!
  assert.equal(final.result.estimate, 87400)
  assert.equal(final.result.actual, 88600)
  assert.equal(final.result.waste, 1200)
  assert.equal(final.result.quoted, true)
  assert.equal(readSettings(db, book).settings.wrap, 1978)
  assert.equal(readSettings(db, book).settings.tea[tea], 92760)
  assert.equal(JSON.stringify(progress(db, id)).includes('损耗'), false)
  assert.equal(JSON.stringify(progress(db, id)).includes('profit'), false)
  const estimate = { id, revision: 9, ...final.sheet, actual: { process: 5400 }, revenue: 100000 }
  assert.equal(saveCosts(db, { ...estimate, standard: { ...estimate.standard, wrap: 10 } }).code, 409)
  assert.equal(saveCosts(db, estimate).code, 200)
  assert.equal(saveCosts(db, estimate).code, 409)
  assert.deepEqual(dashboard(db, 7, true).earnings[0], {
    id,
    estimate: 87400,
    actual: 90000,
    waste: 1200,
    revenue: 100000,
    profit: 10000,
    rate: 10,
    quoted: false,
  })
  assert.equal(dashboard(db, 7, false).earnings.length, 0)
  assert.equal(saveCosts(db, { ...estimate, revision: 10, revenue: 0 }).code, 200)
  const loss = detail(db, id)!.costs!.result
  assert.equal(loss.profit, -90000)
  assert.equal(loss.rate, null)
})

test('补领不能透支锁定包装，取消后只退实际余料，损耗不退库', (t) => {
  const { db, supply, order, set } = setup(t)
  supply.settings.wrap = 40
  writeSupply(db, supply)
  const a = order(),
    b = order()
  set(a, 0)
  set(b, 0)
  const move = (revision: number, action: string, quantity: number, material?: string) =>
    batch(db, { id: a, revision, action, quantity, ...(material ? { material } : {}) }).code
  assert.equal(move(1, '领料', 5), 200)
  assert.equal(move(2, '损耗', 2, 'wrap'), 200)
  assert.equal(move(3, '补领', 2, 'wrap'), 409)
  assert.equal(move(3, '退料', 5), 409)
  assert.equal(set(a, 3, '已取消').code, 200)
  assert.equal(move(4, '退料', 5), 200)
  assert.equal(readSettings(db, book).settings.wrap, 38)
  assert.equal(readSupply(db, book).settings.wrap, 18)
  assert.equal(set(a, 5).code, 409)
  assert.equal(dashboard(db, 7, true).earnings.length, 0)
})

test('无标准价不虚报利润，散茶完工后可补录价格与实际成本', (t) => {
  const { db, order, set } = setup(t)
  const d = initial()
  d.form = 'loose'
  const id = order(active(d))
  set(id, 0)
  batch(db, { id, revision: 1, action: '领料', quantity: 20 })
  batch(db, { id, revision: 2, action: '完工', quantity: 20 })
  assert.equal(dashboard(db, 7, true).unpriced, 1)
  assert.equal(detail(db, id)?.costs?.result.profit, null)
  const standard = { [d.lot]: 12345, pouch: 30, looseBox: 100, process: 1000 }
  assert.equal(saveCosts(db, { id, revision: 3, standard, actual: { pouch: 35 }, revenue: 40000 }).code, 200)
  assert.equal(dashboard(db, 7, true).unpriced, 0)
  const { actual, estimate } = detail(db, id)!.costs!.result
  assert.equal(estimate, 21345)
  assert.equal(actual, 22345)
})

test('多批领料、在制退料与分批完工按双饼配方记账，不重复扣料', (t) => {
  const { db, supply, order, set } = setup(t)
  const d = initial()
  d.cake.pair = true
  d.cake.second = book.lots[1].id
  supply.settings.cakeRate = 10
  writeSupply(db, supply)
  const id = order(active(d))
  const post = (revision: number, action: string, quantity: number) =>
    batch(db, { id, revision, action, quantity, note: '内部工号' }).code
  assert.equal(post(0, '领料', 3), 409)
  assert.equal(set(id, 0, '生产中').code, 409)
  assert.equal(set(id, 0).code, 200)
  const free = readSupply(db, book).settings
  assert.equal(post(1, '领料', 0), 422)
  assert.equal(post(1, '领料', 21), 409)
  assert.equal(post(1, '完工', 1), 409)
  assert.equal(post(1, '领料', 8), 200)
  assert.equal(post(1, '领料', 8), 409)
  assert.equal(set(id, 1, '已取消').code, 409)
  assert.equal(post(2, '领料', 3), 200)
  assert.equal(post(3, '完工', 12), 409)
  assert.equal(post(3, '完工', 6), 200)
  const used = readSettings(db, book)
  assert.equal(used.settings.wrap, 2000 - 22)
  assert.equal(used.settings.double, 300 - 11)
  for (const lot of [d.lot, d.cake.second]) assert.equal(used.settings.tea[lot], 100000 - 11 * 357)
  assert.equal(ledger(db).locked.packs.wrap, 18)
  assert.deepEqual(
    ledger(db).orders.map((o) => o.units),
    [28],
  )
  assert.deepEqual(
    detail(db, id)?.booking?.slots.map((s) => s.units),
    [8, 10, 10],
  )
  assert.equal(post(4, '退料', 6), 409)
  assert.equal(post(4, '退料', 2), 200)
  assert.equal(readSettings(db, book).settings.wrap, 2000 - 18)
  assert.equal(ledger(db).locked.packs.wrap, 22)
  assert.deepEqual(readSupply(db, book).settings, free)
  const result = progress(db, id)!
  assert.equal(result.state, '生产中')
  assert.deepEqual(result.work, { issued: 9, completed: 6 })
  assert.equal(JSON.stringify(result).includes('内部工号'), false)
  assert.equal(result.editable, false)
  assert.equal(set(id, 5, '已确认').code, 409)
  assert.equal(set(id, 5, '生产中', '正常生产').code, 200)
  assert.ok(reserved(db, id))
  assert.equal(post(6, '领料', 11), 200)
  assert.equal(post(7, '完工', 14), 200)
  assert.equal(progress(db, id)?.state, '已完工')
  assert.equal(progress(db, id)?.work?.completed, 20)
  assert.equal(detail(db, id)?.work?.moves.length, 6)
  assert.equal(ledger(db).orders.length, 0)
  assert.deepEqual(readSettings(db, book).settings, free)
  assert.equal(post(8, '领料', 1), 409)
  assert.equal(post(8, '退料', 1), 409)
  assert.equal(set(id, 8, '已取消').code, 409)
  assert.equal(set(id, 8, '已关闭').code, 200)
  assert.equal(set(id, 9).code, 409)
})

test('散茶按盒领料，取消只释放未领部分，未完工余料可再退回仓库', (t) => {
  const { db, order, set } = setup(t)
  const d = initial()
  d.form = 'loose'
  d.loose.sachet = { perBox: 12, grams: 7 }
  const id = order(active(d))
  const run = (revision: number, action: string, quantity: number) =>
    batch(db, { id, revision, action, quantity }).code
  assert.equal(set(id, 0).code, 200)
  assert.equal(run(1, '领料', 7), 200)
  assert.equal(run(2, '完工', 4), 200)
  assert.equal(set(id, 3, '已取消').code, 200)
  assert.equal(ledger(db).orders.length, 0)
  assert.equal(readSupply(db, book).settings.pouch, 10000 - 7 * 12)
  assert.equal(run(4, '完工', 1), 409)
  assert.equal(run(4, '领料', 1), 409)
  assert.equal(run(4, '退料', 4), 409)
  assert.equal(run(4, '退料', 3), 200)
  const left = readSupply(db, book)
  assert.equal(left.demo, true)
  assert.equal(left.settings.pouch, 10000 - 4 * 12)
  assert.equal(left.settings.looseBox, 500 - 4)
  assert.equal(left.settings.tea[d.lot], 100000 - 4 * 12 * 7)
  assert.equal(progress(db, id)?.state, '已取消')
  assert.equal(set(id, 5).code, 409)
})

test('领料事务失败整体回滚，全部退料恢复锁定与已确认状态', (t) => {
  const { db, order, set } = setup(t)
  const id = order()
  set(id, 0)
  const before = readSupply(db, book)
  const issue = { id, revision: 1, action: '领料', quantity: 10 }
  db.exec(
    "CREATE TEMP TRIGGER simulateError BEFORE INSERT ON productionMoves BEGIN SELECT RAISE(ABORT,'test rollback'); END",
  )
  assert.throws(() => batch(db, issue), /test rollback/)
  assert.deepEqual(readSupply(db, book), before)
  db.exec('DROP TRIGGER simulateError')
  assert.equal(batch(db, issue).code, 200)
  assert.equal(batch(db, { ...issue, action: '退料', revision: 2 }).code, 200)
  assert.deepEqual(readSupply(db, book).settings, before.settings)
  assert.equal(detail(db, id)?.state, '已确认')
  assert.equal(ledger(db).locked.packs.wrap, 20)
  assert.equal(set(id, 3, '已取消').code, 200)
  assert.equal(set(id, 4).code, 200)
})

test('按日产能拆单、同日拼单，取消释放空位且不改动其他已确认排期', (t) => {
  const { db, supply, order, set } = setup(t)
  supply.settings.cakeRate = 30
  writeSupply(db, supply)
  const config = active(initial())
  const first = order(),
    second = order()
  const estimate = () => schedule(book, readSupply(db, book), config, '', false)
  const before = estimate()
  assert.equal(set(first, 0).code, 200)
  assert.equal(estimate().days, before.days! + 1)
  assert.equal(readSupply(db, book).settings.tea[config.lot], 100000 - 7140)
  assert.equal(set(first, 0).code, 409)
  assert.equal(set(first, 1, '已确认', '核对包装').code, 200)
  assert.equal(ledger(db).changes, 1)
  assert.equal(set(second, 0).code, 200)
  const kept = reserved(db, second)!
  assert.deepEqual(
    kept.slots.map((s) => s.units),
    [10, 10],
  )
  assert.equal(kept.slots[0].date, reserved(db, first)!.slots[0].date)
  assert.equal(kept.eta, progress(db, second)?.production?.eta)
  assert.equal(set(first, 2, '已取消').code, 200)
  assert.equal(set(first, 2, '已取消').code, 409)
  assert.equal(set(first, 3, '已取消', '取消已确认').code, 200)
  assert.deepEqual(reserved(db, second), kept)
  assert.equal(progress(db, first)?.production, undefined)
  assert.equal(progress(db, first)?.editable, false)
  assert.equal(review(db, { id: first, seq: 0, sample: 'P01', decision: '待审批', reason: '' }).code, 409)
  assert.equal(estimate().eta, before.eta)
  assert.equal(ledger(db).locked.packs.single, 20)
  assert.equal(set(first, 4).code, 200)
  assert.equal(reserved(db, first)!.slots[0].date, kept.slots[0].date)
  assert.equal(set(first, 5, '已关闭').code, 200)
  assert.equal(set(second, 1, '跟进中').code, 200)
  assert.equal(ledger(db).orders.length, 0)
  assert.equal(readSupply(db, book).settings.single, supply.settings.single)
})

test('打样推迟排产，双饼按批次占料，散茶独立排产且与饼茶共享原料', (t) => {
  const { db, supply, order, set } = setup(t)
  const d = initial()
  d.cake.pair = true
  d.cake.second = book.lots[1].id
  const config = active(d)
  const r = supply.settings
  r.cakeRate = 20
  r.looseRate = 80
  r.tea[d.lot] = 8140
  writeSupply(db, supply)
  const a = order(config, true),
    b = order(config, false)
  assert.equal(set(a, 0).code, 200)
  const multi = reserved(db, a)!
  assert.deepEqual(multi.stock.packs, { wrap: 40, double: 20 })
  assert.deepEqual(multi.stock.tea, { [d.lot]: 7140, [d.cake.second]: 7140 })
  assert.equal(set(b, 0).code, 409)
  assert.equal(detail(db, b)?.revision, 0)
  d.form = 'loose'
  const loose = active(d)
  const c = order(loose, true)
  assert.equal(set(c, 0).code, 200)
  const bag = reserved(db, c)!
  assert.equal(
    Date.parse(bag.slots[0].date) - Date.parse(bag.start),
    (r.queue + r.sample + r.setup + 1) * day,
  )
  assert.deepEqual(
    bag.slots.map((s) => s.units),
    [80, 80, 40],
  )
  assert.equal(bag.slots[0].date, multi.slots[0].date)
  assert.equal(bag.stock.packs.looseBox, 20)
  assert.equal(bag.stock.packs.pouch, 200)
  const net = readSupply(db, book)
  assert.equal(net.settings.tea[d.lot], 0)
  const result = evaluate(book, net, { config: loose, edition: book.edition, date: '', sample: false })
  assert.equal(result.eta, null)
  assert.ok(result.alternatives.some((a) => a.change.lot))
  assert.equal(set(a, 1, '已取消').code, 200)
  assert.equal(set(b, 0).code, 200)
})

async function race(dir: string, ids: string[], issue = false) {
  const workers = ids.map(
    (id) => new Worker(new URL('./helpers/confirm.ts', import.meta.url), { workerData: { dir, id, issue } }),
  )
  try {
    await Promise.all(workers.map((w) => once(w, 'message')))
    const done = workers.map((w) => once(w, 'message'))
    for (const w of workers) w.postMessage('confirm')
    assert.deepEqual((await Promise.all(done)).map((x) => x[0]).sort(), [200, 409])
  } finally {
    await Promise.all(workers.map((w) => w.terminate()))
  }
}

test('两个数据库连接并发确认时只有一个能锁定最后一份包材', async (t) => {
  const { db, dir, supply, order } = setup(t)
  supply.settings.single = 20
  writeSupply(db, supply)
  await race(dir, [order(), order()])
  assert.equal(ledger(db).orders.length, 1)
  assert.equal(readSupply(db, book).settings.single, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM followup').get()!.n, 1)
})

test('两个工位并发领同一批，库存与流水只能变动一次', async (t) => {
  const { db, dir, order, set } = setup(t)
  const id = order()
  set(id, 0)
  await race(dir, [id, id], true)
  assert.equal(readSettings(db, book).settings.single, 392)
  assert.equal(ledger(db).locked.packs.single, 12)
  assert.equal(detail(db, id)?.work?.moves.length, 1)
})

test('已锁定数量与日产能下限保护，过期预览不可提交，公共接口不暴露排产明细', async (t) => {
  const { db, dir, supply, order, set } = setup(t)
  const prev = process.env
  process.env = { ...prev, ASSAMICA_ADMIN_KEY: 'test-admin', ASSAMICA_DATA_DIR: dir }
  t.after(() => {
    process.env = prev
  })
  supply.settings.cakeRate = 20
  writeSupply(db, supply)
  const a = order(),
    b = order()
  const config = active(initial())
  const demand = { config, edition: book.edition, date: '', sample: false }
  const estimate = async () =>
    (
      await POST(
        new Request('http://localhost/api/delivery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(demand),
        }),
      )
    ).json()
  const old = await estimate()
  assert.equal(set(a, 0).code, 200)
  const next = await estimate()
  assert.equal(next.days, old.days + 1)
  assert.equal(next.stages.find((x: { name: string }) => x.name === '排期顺延').days, 1)
  assert.equal(JSON.stringify(next).includes(a), false)
  assert.equal(
    record(db, { id: b, state: '已确认', revision: 0, memo: '', supplyRevision: old.revision }).code,
    409,
  )
  assert.equal(reserved(db, b), null)
  const snapshot = readSettings(db, book)
  for (const settings of [
    { single: 19 },
    { cakeRate: 19 },
    { tea: { ...supply.settings.tea, [config.lot]: 7139 } },
  ]) {
    const newData = { ...snapshot, settings: { ...snapshot.settings, ...settings } }
    assert.ok(conflict(newData, ledger(db)))
    const res = await PUT(
      new Request('http://localhost/api/admin/supply', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-admin' },
        body: JSON.stringify(newData),
      }),
    )
    assert.equal(res.status, 409)
  }
  assert.equal(set(a, 1, '已取消').code, 200)
  assert.equal((await estimate()).eta, old.eta)
  assert.equal((await estimate()).revision, next.revision + 1)
})
