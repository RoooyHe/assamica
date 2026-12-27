import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { active, defaultCatalog as book, initial, quote } from '../lib/catalog.ts'
import { openStore, place } from '../server/orders.ts'
import { detail, record, summaries } from '../server/followup.ts'
import { batch } from '../server/production.ts'
import { dispatch, shipping, receive } from '../server/shipping.ts'
import { progress } from '../server/customer.ts'
import { readSupply } from '../server/supply.ts'
import { PATCH, POST as buyer } from '../app/api/customer/route.ts'
import { submitCase, processCase, sendBack } from '../server/service.ts'
import { saveCosts } from '../server/costs.ts'
import { account, postPayment, saveRate } from '../server/billing.ts'
import { installment, toFen } from '../lib/billing.ts'
import { dashboard } from '../server/followup.ts'
import sharp from 'sharp'
import { POST } from '../app/api/logistics/route.ts'

function setup(t: TestContext, finish = true) {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-ship-'))
  const db = openStore(dir)
  const prev = process.env
  process.env = { ...prev, ASSAMICA_DATA_DIR: dir, ASSAMICA_LOGISTICS_KEY: 'logistics-test' }
  t.after(() => {
    process.env = prev
    db.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  })
  const draft = initial()
  draft.form = 'loose'
  const config = active(draft)
  const purchase = place(db, {
    config,
    contact: { name: '测试', address: 'x@example.org', note: '', date: '' },
    key: randomUUID(),
    confirmed: true,
    edition: book.edition,
    expectedFen: quote(config).total,
  })
  const id = String(purchase.id)
  assert.equal(record(db, { id, state: '已确认', revision: 0, memo: '' }).code, 200)
  const produce = (revision: number, quantity: number) =>
    batch(db, { id, revision, action: '完工', quantity })
  batch(db, { id, revision: 1, action: '领料', quantity: 20 })
  if (finish) assert.equal(produce(2, 20).code, 200)
  const ship = (revision: number, quantity: number, waybill = 'SF1001') =>
    dispatch(db, { id, revision, action: 'ship', quantity, carrier: '顺丰', waybill })
  const track = (revision: number, stage: string) =>
    dispatch(db, { id, revision, action: 'track', seq: 1, stage, description: '到达网点' })
  return { db, dir, id, ship, track, produce, tracking: purchase.tracking }
}

test('整单完工自动入库，按盒分批出库并按运单搜索，不二次扣减原料', (t) => {
  const { db, id, ship, produce } = setup(t, false)
  assert.equal(produce(2, 8).code, 200)
  assert.equal(shipping(db, id), null)
  assert.equal(ship(3, 5).code, 409)
  assert.equal(produce(3, 12).code, 200)
  assert.equal(produce(3, 12).code, 409)
  assert.equal(shipping(db, id)?.stocked, 20)
  assert.equal(shipping(db, id)?.available, 20)
  assert.equal(summaries(db, '', '待发货').total, 1)
  const inventory = readSupply(db, book)
  assert.equal(ship(4, 0).code, 422)
  assert.equal(ship(4, 1.5).code, 422)
  assert.equal(ship(4, 4, ' ').code, 422)
  assert.equal(ship(4, 8).code, 200)
  assert.equal(ship(4, 8, 'SF1002').code, 409)
  assert.equal(ship(5, 8, 'sf1001').code, 409)
  assert.equal(ship(5, 13, 'SF1002').code, 409)
  assert.equal(detail(db, id)?.shipping?.available, 12)
  assert.equal(summaries(db, 'sf100', '部分发货').total, 1)
  assert.equal(record(db, { id, state: '已关闭', revision: 5, memo: '' }).code, 409)
  assert.equal(ship(5, 12, 'SF1002').code, 200)
  assert.equal(progress(db, id)?.shipping?.status, '已发货')
  assert.equal(progress(db, id)?.purchaseUnit, '盒')
  assert.equal(ship(6, 1, 'SF1003').code, 409)
  assert.deepEqual(readSupply(db, book), inventory)
})

test('物流回调验权、幂等、拒绝回退，客户独立确认每个包裹', async (t) => {
  const { db, id, ship, track, tracking } = setup(t)
  assert.equal(ship(3, 9).code, 200)
  assert.equal(ship(4, 11, 'SF2002').code, 200)
  assert.equal(track(5, '运输中').code, 200)
  assert.equal(track(6, '已揽收').code, 409)
  const body = {
    carrier: '顺丰',
    waybill: 'SF1001',
    eventId: 'e1',
    stage: '派送中',
    description: '杭州配送站',
    occurredAt: Date.now(),
  }
  const push = (key: string, data = body) =>
    POST(
      new Request('http://localhost/api/logistics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(data),
      }),
    )
  assert.equal((await push('wrong')).status, 401)
  assert.equal((await push('logistics-test')).status, 200)
  assert.equal((await push('logistics-test')).status, 200)
  assert.equal((await push('logistics-test', { ...body, eventId: 'old', occurredAt: 1 })).status, 409)
  assert.equal(detail(db, id)?.revision, 7)
  assert.equal(track(7, '已送达').code, 200)
  assert.equal(shipping(db, id)?.received, 0)
  assert.equal(track(8, '运输中').code, 409)
  const accept = (seq: number, token = tracking, order = id) =>
    PATCH(
      new Request('http://localhost/api/customer', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Order': order, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ seq }),
      }),
    )
  assert.equal((await accept(1, 'wrong')).status, 403)
  assert.equal((await accept(1, tracking, 'AS-12345678-0000')).status, 403)
  assert.equal((await accept(3)).status, 404)
  const result = await (await accept(1)).json()
  assert.equal(result.shipping.status, '部分收货')
  assert.equal(result.shipping.received, 9)
  assert.equal(result.shipping.parcels[1].events[0].stage, '确认收货')
  assert.equal(result.costs, undefined)
  assert.equal(result.shipping.parcels[1].events.length, 5)
  assert.equal((await accept(1)).status, 200)
  assert.equal(detail(db, id)?.revision, 9)
  assert.equal(track(9, '物流异常').code, 409)
  assert.equal((await accept(2)).status, 200)
  assert.equal(progress(db, id)?.shipping?.status, '已收货')
  assert.equal(progress(db, id)?.shipping?.received, 20)
  assert.equal(record(db, { id, state: '已关闭', revision: 10, memo: '' }).code, 200)
  assert.equal(receive(db, id, { seq: 2 }).code, 200)
})

test('两个工位并发出库只有一个成功，发货记录写入异常时整体回滚', async (t) => {
  const { db, dir, id, ship } = setup(t)
  db.exec("CREATE TEMP TRIGGER failShip BEFORE INSERT ON followup BEGIN SELECT RAISE(ABORT,'rollback'); END")
  assert.throws(() => ship(3, 20), /rollback/)
  db.exec('DROP TRIGGER failShip')
  assert.equal(shipping(db, id)?.available, 20)
  const workers = ['SF1001', 'SF2002'].map(
    (waybill) =>
      new Worker(new URL('./helpers/confirm.ts', import.meta.url), {
        workerData: {
          dir,
          dispatch: { id, revision: 3, quantity: 15, waybill, carrier: '顺丰', action: 'ship' },
        },
      }),
  )
  try {
    await Promise.all(workers.map((w) => once(w, 'message')))
    const done = workers.map((w) => once(w, 'message'))
    workers.forEach((w) => w.postMessage('ship'))
    assert.deepEqual((await Promise.all(done)).map((x) => x[0]).sort(), [200, 409])
    assert.equal(shipping(db, id)?.available, 5)
    assert.equal(shipping(db, id)?.parcels.length, 1)
  } finally {
    await Promise.all(workers.map((w) => w.terminate()))
  }
})

function requestForm(kind = '退货', quantity = 4, previous = 0, seq = 1) {
  const form = new FormData()
  for (const [key, value] of Object.entries({ kind, quantity, seq, previous, reason: '外箱破损' }))
    form.set(key, String(value))
  return form
}
test('售后限已签收原包裹，照片验权、重编码和数量校验，拒绝后释放可申请量', async (t) => {
  const { db, id, ship, tracking } = setup(t)
  ship(3, 8)
  const post = (body: FormData | undefined, query = 'service=1', key = tracking) =>
    buyer(
      new Request('http://localhost/api/customer?' + query, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'X-Order': id },
        body,
      }),
    )
  assert.equal((await post(requestForm())).status, 409)
  receive(db, id, { seq: 1 })
  const invalid = requestForm()
  invalid.append('photo', new Blob(['abc'], { type: 'image/jpeg' }), 'bad.jpg')
  assert.equal((await post(invalid)).status, 422)
  const upload = requestForm()
  const data = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'white' } })
    .png()
    .toBuffer()
  const file = new Blob([new Uint8Array(data)], { type: 'image/png' })
  for (let i = 0; i < 4; i++) upload.append('photo', file, 'image.png')
  assert.equal((await post(upload)).status, 422)
  upload.set('photo', file, 'image.png')
  assert.equal((await post(upload)).status, 200)
  assert.equal((await post(upload)).status, 409)
  assert.equal((await post(requestForm('换货', 5, 1))).status, 409)
  assert.equal((await post(undefined, 'photo=1&position=0', 'wrong')).status, 403)
  const image = await post(undefined, 'photo=1&position=0')
  assert.equal(image.status, 200)
  assert.equal((await sharp(await image.arrayBuffer()).metadata()).format, 'jpeg')
  assert.equal(summaries(db, '', '待审核').total, 1)
  const reject = { id, revision: 6, num: 1, action: '拒绝', reply: '请核对包裹' }
  assert.equal(processCase(db, { ...reject, reply: ' ' }).code, 422)
  assert.equal(processCase(db, reject).code, 200)
  assert.equal((await post(requestForm('退货', 8, 1))).status, 200)
  assert.equal(summaries(db).serviceCounts.待审核, 1)
})

test('部分合格入库、报损、线下退款和费用同步成本与看板，防止重复入账和原单超发', async (t) => {
  const { db, id, ship } = setup(t)
  ship(3, 20)
  receive(db, id, { seq: 1 })
  const standard = Object.fromEntries(
    Object.keys(detail(db, id)!.costs!.sheet.standard).map((k) => [k, k === 'process' ? 20000 : 0]),
  )
  const sheet = { id, revision: 5, standard, actual: {}, revenue: 50000 }
  assert.equal(saveCosts(db, sheet).code, 200)
  const before = readSupply(db, book)
  assert.equal((await submitCase(db, id, requestForm())).code, 200)
  assert.equal(processCase(db, { id, revision: 7, num: 1, action: '通过', reply: '请寄回' }).code, 200)
  assert.equal(sendBack(db, id, { num: 1, carrier: '顺丰', waybill: 'SF9090' }).code, 200)
  assert.equal(summaries(db, 'sf9090', '处理中').total, 1)
  const accept = { id, revision: 9, num: 1, action: '验收入库', good: 3, refund: 10000, fee: 400 }
  assert.equal(processCase(db, { ...accept, good: 5 }).code, 422)
  assert.equal(processCase(db, { ...accept, refund: 50001 }).code, 422)
  assert.equal(processCase(db, { ...accept, revision: 8 }).code, 409)
  db.exec(
    "CREATE TEMP TRIGGER rollbackService BEFORE INSERT ON followup BEGIN SELECT RAISE(ABORT,'rollback'); END",
  )
  assert.throws(() => processCase(db, accept), /rollback/)
  db.exec('DROP TRIGGER rollbackService')
  assert.equal(shipping(db, id)?.available, 0)
  assert.equal(processCase(db, accept).code, 200)
  assert.equal(processCase(db, { ...accept, revision: 10 }).code, 409)
  assert.equal(ship(10, 1, 'SF3333').code, 409)
  assert.equal(shipping(db, id)?.available, 3)
  assert.equal(shipping(db, id)?.status, '已收货')
  assert.deepEqual(readSupply(db, book), before)
  assert.equal(summaries(db, '', '已结束').total, 1)
  const report = detail(db, id)!.costs!
  assert.equal(report.result.actual, 17400)
  assert.equal(report.result.revenue, 40000)
  assert.equal(report.result.profit, 22600)
  assert.equal(report.result.rate, 56.5)
  assert.equal(dashboard(db, 7, true).earnings[0].profit, 22600)
  assert.equal(progress(db, id)!.services[0].fee, undefined)
  assert.equal(saveCosts(db, { ...sheet, revision: 10, revenue: 5000 }).code, 422)
  assert.equal(saveCosts(db, { ...sheet, revision: 10, actual: { process: 30000 } }).code, 200)
  assert.equal(detail(db, id)!.costs!.result.actual, 25900)
})

test('换货须先收回，售后出库与原单分开，换货补发包裹可跟踪和签收', async (t) => {
  const { db, id, ship } = setup(t)
  ship(3, 8)
  receive(db, id, { seq: 1 })
  const act = (num: number, fields: object) =>
    processCase(db, { id, revision: detail(db, id)!.revision, num, ...fields }).code
  const allow = { action: '通过', reply: '已受理' }
  const replace = { action: '售后发货', carrier: '顺丰', waybill: 'SF2002', fromStock: 1, extra: 300 }
  await submitCase(db, id, requestForm('换货', 2))
  assert.equal(act(1, allow), 200)
  assert.equal(act(1, replace), 409)
  assert.equal(act(1, { action: '验收入库', good: 1, fee: 500, refund: 0 }), 200)
  assert.equal(shipping(db, id)!.available, 13)
  assert.equal(ship(detail(db, id)!.revision, 13, 'SF4000').code, 409)
  assert.equal(act(1, { ...replace, fromStock: 2 }), 422)
  assert.equal(act(1, { ...replace, waybill: 'SF1001' }), 409)
  assert.equal(act(1, replace), 200)
  assert.equal(shipping(db, id)!.shipped, 8)
  assert.equal(shipping(db, id)!.available, 12)
  assert.equal(shipping(db, id)!.status, '部分发货')
  assert.equal(
    dispatch(db, { id, revision: detail(db, id)!.revision, action: 'track', seq: 2, stage: '已送达' }).code,
    200,
  )
  assert.equal(receive(db, id, { seq: 2 }).code, 200)
  assert.equal(progress(db, id)!.services[0].stage, '已完成')
  assert.equal((await submitCase(db, id, requestForm('补发', 1, 1, 2))).code, 409)
  assert.equal((await submitCase(db, id, requestForm('补发', 1, 1))).code, 200)
  assert.equal(act(2, allow), 200)
  assert.equal(act(2, { ...replace, fromStock: 0, waybill: 'SF9000' }), 200)
  assert.equal(receive(db, id, { seq: 3 }).code, 200)
  assert.equal(progress(db, id)!.services[0].stage, '已完成')
  assert.equal(ship(detail(db, id)!.revision, 12, 'SF4000').code, 200)
  assert.equal(shipping(db, id)!.available, 0)
  assert.equal(detail(db, id)!.costs!.service!.charges, 1100)
})

test('升级旧库存视图保留历史发货，已关闭签收单可继续售后', async (t) => {
  const { db, id, dir, ship } = setup(t)
  ship(3, 20)
  receive(db, id, { seq: 1 })
  assert.equal(record(db, { id, state: '已关闭', revision: 5, memo: '' }).code, 200)
  db.exec('DROP VIEW finishedGoods; CREATE VIEW finishedGoods AS SELECT id FROM productionTotals')
  const upgraded = openStore(dir)
  try {
    assert.equal(shipping(upgraded, id)!.received, 20)
    assert.equal((await submitCase(upgraded, id, requestForm('补发', 1))).code, 200)
    assert.equal(
      processCase(upgraded, { id, num: 1, revision: 7, action: '通过', reply: '今日寄出' }).code,
      200,
    )
    assert.equal(
      processCase(upgraded, {
        id,
        num: 1,
        revision: 8,
        action: '售后发货',
        carrier: '顺丰',
        waybill: 'SF1002',
        fromStock: 0,
        extra: 1200,
      }).code,
      200,
    )
    assert.equal(dispatch(upgraded, { id, revision: 9, action: 'track', seq: 2, stage: '已揽收' }).code, 200)
    assert.equal(receive(upgraded, id, { seq: 2 }).code, 200)
    assert.equal(summaries(upgraded, '', '已结束').total, 1)
    assert.equal(detail(upgraded, id)!.state, '已关闭')
  } finally {
    upgraded.close()
  }
})

test('定金快照、尾差、分批到账与过期写入校验，防止超收和调低成交额', (t) => {
  const { db, id } = setup(t)
  assert.equal(saveRate(db, { previous: 30, percent: 40 }).code, 200)
  assert.equal(saveRate(db, { previous: 30, percent: 55 }).code, 409)
  assert.equal(saveRate(db, { previous: 40, percent: 101 }).code, 422)
  assert.equal(account(db, id)!.percent, 30)
  assert.equal(summaries(db).finance.defaultRate, 40)
  assert.equal(toFen('1.19'), 119)
  assert.ok(Number.isNaN(toFen('1.019')))
  const plan = { id, revision: 3, action: '付款约定', percent: 50, gross: 10001 }
  assert.equal(postPayment(db, plan).code, 200)
  assert.deepEqual(installment(account(db, id)!), {
    deposit: 5001,
    final: 5000,
    depositLeft: 5001,
    finalLeft: 5000,
  })
  const pay = { id, action: '收款', method: '银行转账', revision: 4, reference: 'pay1', amount: 2800 }
  assert.equal(postPayment(db, pay).code, 200)
  assert.equal(postPayment(db, { ...pay, reference: 'pay2' }).code, 409)
  assert.equal(postPayment(db, { ...pay, revision: 5, reference: 'PAY1' }).code, 409)
  assert.equal(postPayment(db, { ...plan, revision: 5, gross: 1 }).code, 409)
  assert.equal(postPayment(db, { ...pay, revision: 5, amount: 7202, reference: 'pay2' }).code, 409)
  assert.equal(summaries(db, 'pay1', '部分收款').finance.unpaid, 7201)
  assert.equal(installment(account(db, id)!).depositLeft, 2201)
  assert.equal(postPayment(db, { ...pay, revision: 5, amount: 7201, reference: 'pay2' }).code, 200)
  assert.equal(account(db, id)!.unpaid, 0)
  assert.equal(summaries(db, '', '已结清').total, 1)
  assert.equal(progress(db, id)!.billing!.entries[0].reference, undefined)
  assert.equal(detail(db, id)!.billing!.entries[0].reference, 'pay2')
})

test('上传凭证验权，审核前不入账，退回可重提，确认与冲突回滚', async (t) => {
  const { db, id, tracking } = setup(t)
  const bytes = await sharp({ create: { width: 24, height: 16, channels: 3, background: 'white' } })
    .png()
    .toBuffer()
  const post = (query: string, body?: FormData, key = tracking) =>
    buyer(
      new Request('http://localhost/api/customer?' + query, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'X-Order': id },
        body,
      }),
    )
  const f = new FormData()
  f.set('amount', '20.01')
  f.set('method', '微信支付')
  f.set('reference', 'X123')
  f.set('image', new Blob(['no']), 'bad.jpg')
  assert.equal((await post('billing', f)).status, 422)
  f.set('image', new Blob([new Uint8Array(bytes)]), 'ok.png')
  assert.equal((await post('billing', f, 'wrong')).status, 403)
  assert.equal((await post('billing', f)).status, 200)
  assert.equal((await post('billing', f)).status, 409)
  assert.equal(summaries(db, '', '凭证待核').finance.verifying, 1)
  assert.equal((await post('voucher=1', undefined, 'wrong')).status, 403)
  assert.equal((await post('voucher=1')).headers.get('content-type'), 'image/jpeg')
  assert.equal(account(db, id)!.paid, 0)
  assert.equal(
    postPayment(db, { id, revision: 4, action: '退回凭证', reason: '未到账', voucher: 1 }).code,
    200,
  )
  assert.equal((await post('billing', f)).status, 200)
  const confirm = {
    id,
    revision: 6,
    action: '收款',
    method: '微信支付',
    reference: 'X123',
    amount: 2001,
    voucher: 2,
  }
  assert.equal(postPayment(db, { ...confirm, amount: 2000 }).code, 409)
  assert.equal(postPayment(db, { ...confirm, voucher: undefined }).code, 409)
  db.exec(
    "CREATE TEMP TRIGGER rollbackPayment BEFORE INSERT ON followup BEGIN SELECT RAISE(ABORT,'rollback'); END",
  )
  assert.throws(() => postPayment(db, confirm), /rollback/)
  db.exec('DROP TRIGGER rollbackPayment')
  assert.equal(account(db, id)!.verifying, 1)
  assert.equal(postPayment(db, confirm).code, 200)
  assert.equal(postPayment(db, confirm).code, 409)
  assert.equal(account(db, id)!.paid, 2001)
  assert.equal(account(db, id)!.verifying, 0)
  assert.equal(account(db, id)!.vouchers[1].reason, '未到账')
})

test('退货抵减应收，分批退款冲减净实收，毛利只抵减一次', async (t) => {
  const { db, id, ship } = setup(t)
  const act = (d: object) => postPayment(db, { id, revision: detail(db, id)!.revision, ...d }).code
  assert.equal(act({ action: '付款约定', gross: 100000, percent: 30 }), 200)
  assert.equal(act({ action: '收款', amount: 100000, reference: 'BANK1', method: '银行转账' }), 200)
  ship(5, 20)
  receive(db, id, { seq: 1 })
  await submitCase(db, id, requestForm())
  assert.equal(processCase(db, { id, revision: 8, num: 1, action: '通过', reply: '请寄回' }).code, 200)
  assert.equal(
    processCase(db, { id, revision: 9, num: 1, action: '验收入库', good: 2, refund: 16000, fee: 80 }).code,
    200,
  )
  assert.equal(summaries(db, '', '待退款').finance.excess, 16000)
  const refund = { action: '退款', amount: 5000, method: '银行转账', reference: 'BANK2', service: 1 }
  assert.equal(act({ ...refund, service: 2 }), 409)
  assert.equal(act(refund), 200)
  assert.equal(act(refund), 409)
  assert.equal(account(db, id)!.due, 84000)
  assert.equal(account(db, id)!.paid, 95000)
  assert.equal(act({ ...refund, amount: 11001, reference: 'BANK3' }), 409)
  assert.equal(act({ ...refund, amount: 11000, reference: 'BANK3' }), 200)
  assert.equal(detail(db, id)!.costs!.result.revenue, 84000)
  assert.equal(progress(db, id)!.billing!.refundsPaid, 16000)
  assert.equal(summaries(db).finance.paid, 84000)
  assert.equal(account(db, id)!.paymentState, '已结清')
  assert.equal(summaries(db, '', '', 1, 'live').finance.due, 0)
  assert.equal(summaries(db, 'BANK1', '', 1, 'demo').finance.due, 84000)
  assert.equal(summaries(db, '', '', 1, 'demo').serviceCounts.已结束, 1)
})

test('订单取消后只允许退回原收款，冻结原付款计划', (t) => {
  const { db, id } = setup(t, false)
  batch(db, { id, revision: 2, action: '退料', quantity: 20 })
  const pay = { id, action: '收款', method: '银行转账', revision: 3, reference: 'CN1', amount: 1000 }
  assert.equal(postPayment(db, pay).code, 200)
  assert.equal(record(db, { id, revision: 4, state: '已取消', memo: '' }).code, 200)
  assert.equal(account(db, id)!.due, 0)
  assert.equal(account(db, id)!.excess, 1000)
  assert.equal(postPayment(db, { ...pay, revision: 5, reference: 'CN2' }).code, 409)
  assert.equal(postPayment(db, { ...pay, revision: 5, action: '退款', reference: 'CN2' }).code, 200)
  assert.equal(account(db, id)!.paid, 0)
})

test('升级前已登记的线下退款只迁移一次，可补录原始收款', async (t) => {
  const { db, id, dir, ship } = setup(t)
  ship(3, 20)
  receive(db, id, { seq: 1 })
  await submitCase(db, id, requestForm())
  processCase(db, { id, revision: 6, num: 1, action: '通过', reply: '请寄回' })
  assert.equal(
    processCase(db, { id, revision: 7, num: 1, action: '验收入库', good: 1, fee: 0, refund: 1200 }).code,
    200,
  )
  db.exec(
    'DROP VIEW orderBalances; DROP TABLE cashLedger; DROP TABLE vouchers; DROP TABLE paymentTerms; DROP TABLE paymentDefault',
  )
  for (let i = 0; i < 2; i++) {
    const upgraded = openStore(dir)
    try {
      const a = account(upgraded, id)!
      assert.equal(a.refundsPaid, 1200)
      assert.equal(a.entries.length, 1)
      assert.equal(a.unpaid, a.gross)
    } finally {
      upgraded.close()
    }
  }
  const gross = account(db, id)!.gross
  assert.equal(
    postPayment(db, { id, revision: 8, action: '收款', method: '现金', reference: 'legacy1', amount: gross })
      .code,
    200,
  )
  assert.equal(account(db, id)!.paid, gross - 1200)
  assert.equal(account(db, id)!.paymentState, '已结清')
})
