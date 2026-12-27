import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { PDFDocument } from 'pdf-lib'
import { initial, active, quote, defaultCatalog } from '../lib/catalog.ts'
import { invoiceAvailable } from '../lib/invoices.ts'
import { openStore, place } from '../server/orders.ts'
import { record, detail, summaries } from '../server/followup.ts'
import { postPayment } from '../server/billing.ts'
import { invoiceBook, customerInvoice, manageInvoice } from '../server/invoices.ts'
import { POST } from '../app/api/customer/route.ts'
import { batch } from '../server/production.ts'
import { dispatch, receive } from '../server/shipping.ts'
import { submitCase, processCase } from '../server/service.ts'

function fields(data: Record<string, string | number>) {
  const f = new FormData()
  for (const [k, v] of Object.entries(data)) f.set(k, String(v))
  return f
}
async function pdf(title: string) {
  const d = await PDFDocument.create()
  d.addPage().drawText('TEST ONLY ' + title)
  return new Blob([new Uint8Array(await d.save())], { type: 'application/pdf' })
}
function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-invoice-'))
  const db = openStore(dir)
  const prev = process.env
  process.env = { ...prev, ASSAMICA_DATA_DIR: dir }
  t.after(() => {
    process.env = prev
    db.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  })
  const config = active(initial())
  const create = () =>
    place(db, {
      config,
      contact: { name: '测试', address: 'test@example.com', date: '', note: '' },
      edition: defaultCatalog.edition,
      confirmed: true,
      expectedFen: quote(config).total,
      key: randomUUID(),
    })
  const order = create(),
    id = String(order.id)
  const form = (amount = '400.01', previous = 0) =>
    fields({
      action: '申请',
      buyer: '企业',
      title: '测试茶厂',
      taxId: 'TEST12345678',
      type: '专用发票',
      email: 'demo@example.org',
      amount,
      previous,
    })
  assert.equal(customerInvoice(db, id, form()).code, 409)
  assert.equal(record(db, { id, state: '已确认', memo: '', revision: 0 }).code, 200)
  const change = (gross: number, revision: number) =>
    postPayment(db, { id, revision, action: '付款约定', percent: 30, gross })
  assert.equal(change(100000, 1).code, 200)
  const admin = (action: string, num: number, revision: number, number = '', file?: Blob, reason = '') => {
    const f = fields({ id, num, revision, action, number, reason })
    if (file) f.set('pdf', file, 'test.pdf')
    return manageInvoice(db, f)
  }
  const buyer = (query: string, body?: FormData, auth = order) =>
    POST(
      new Request('http://localhost/api/customer?' + query, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + auth.tracking, 'X-Order': String(auth.id) },
        body,
      }),
    )
  return { db, id, form, admin, buyer, create, change, book: () => invoiceBook(db, id)! }
}

test('客户开票验权，申请占用额度，撤回和退回后释放', async (t) => {
  const { db, id, form, buyer, book, admin } = setup(t)
  const bad = form()
  bad.set('taxId', '')
  assert.equal((await buyer('invoice=1', bad)).status, 422)
  bad.set('buyer', '个人')
  assert.equal((await buyer('invoice=1', bad)).status, 422)
  bad.set('type', '普通发票')
  assert.equal((await buyer('invoice=1', bad)).status, 200)
  assert.equal(book().invoiced, 0)
  assert.equal(book().unbilled, 100000)
  assert.equal(invoiceAvailable(book()), 59999)
  assert.equal(customerInvoice(db, id, form()).code, 409)
  assert.equal(customerInvoice(db, id, form('600', 1)).code, 409)
  assert.equal(summaries(db, '', '开票待审').total, 1)
  assert.equal(customerInvoice(db, id, fields({ action: '撤回', num: 1 })).code, 200)
  assert.equal(invoiceAvailable(book()), 100000)
  assert.equal((await admin('通过', 1, 4)).code, 409)
  assert.equal(customerInvoice(db, id, form('1000', 1)).code, 200)
  assert.equal((await admin('退回', 2, 5)).code, 422)
  assert.equal((await admin('退回', 2, 5, '', undefined, '请核对抬头')).code, 200)
  assert.equal(invoiceAvailable(book()), 100000)
  assert.equal(book().requests[0].reason, '请核对抬头')
})

test('分次开票需审批，防止重复票号和重复文件，只能下载对应订单原始 PDF', async (t) => {
  const { db, id, form, buyer, admin, book, create } = setup(t)
  const one = await pdf('ONE'),
    two = await pdf('TWO')
  assert.equal(customerInvoice(db, id, form()).code, 200)
  assert.equal((await admin('开票', 1, 3, 'ABC123', one)).code, 409)
  assert.equal((await admin('通过', 1, 3)).code, 200)
  assert.equal(summaries(db).invoiceCounts.待开票, 1)
  assert.equal((await admin('开票', 1, 4, 'ABC123', new Blob(['fake']))).code, 422)
  assert.equal((await admin('开票', 1, 3, 'ABC123', one)).code, 409)
  db.exec(
    "CREATE TEMP TRIGGER rollbackInvoice BEFORE INSERT ON followup BEGIN SELECT RAISE(ABORT,'rollback'); END",
  )
  await assert.rejects(admin('开票', 1, 4, 'ABC123', one), /rollback/)
  db.exec('DROP TRIGGER rollbackInvoice')
  assert.equal((await buyer('invoiceFile=1')).status, 404)
  assert.equal((await admin('开票', 1, 4, 'ABC123', one)).code, 200)
  assert.equal(book().invoiced, 40001)
  assert.equal(summaries(db, 'abc123', '部分开票').total, 1)
  assert.equal((await buyer('invoiceFile=1', undefined, create())).status, 404)
  const file = await buyer('invoiceFile=1')
  assert.equal(file.headers.get('content-type'), 'application/pdf')
  assert.equal(file.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await file.arrayBuffer(), await one.arrayBuffer())
  assert.equal(customerInvoice(db, id, form('599.99', 1)).code, 200)
  assert.equal((await admin('通过', 2, 6)).code, 200)
  assert.equal((await admin('开票', 2, 7, 'abc123', two)).code, 409)
  assert.equal((await admin('开票', 2, 7, 'ABC124', one)).code, 409)
  assert.equal((await admin('开票', 2, 7, 'ABC124', two)).code, 200)
  assert.equal(summaries(db, '', '已全开').rows[0].unbilled, 0)
  assert.equal(book().invoiced, 100000)
  assert.equal(detail(db, id)!.billing!.paid, 0)
})

test('改价阻止超额开票，售后抵减后保留原票并支持整票冲红', async (t) => {
  const { db, id, form, book, admin, change, buyer } = setup(t)
  const one = await pdf('BLUE'),
    red = await pdf('RED')
  customerInvoice(db, id, form('1000'))
  await admin('通过', 1, 3)
  assert.equal(change(98000, 4).code, 200)
  assert.equal(book().invoiceExcess, 2000)
  assert.equal((await admin('开票', 1, 5, 'INV123', one)).code, 409)
  assert.equal(change(100000, 5).code, 200)
  assert.equal((await admin('开票', 1, 6, 'INV123', one)).code, 200)
  batch(db, { id, revision: 7, action: '领料', quantity: 20 })
  batch(db, { id, revision: 8, action: '完工', quantity: 20 })
  dispatch(db, { id, revision: 9, action: 'ship', quantity: 20, carrier: '顺丰', waybill: 'SF1234' })
  receive(db, id, { seq: 1 })
  await submitCase(db, id, fields({ seq: 1, quantity: 2, kind: '退货', previous: 0, reason: '破损' }))
  processCase(db, { id, num: 1, revision: 12, action: '通过', reply: '请寄回' })
  assert.equal(
    processCase(db, { id, num: 1, revision: 13, action: '验收入库', good: 0, fee: 0, refund: 12000 }).code,
    200,
  )
  assert.equal(summaries(db, '', '开票异常').total, 1)
  assert.equal(book().invoiceExcess, 12000)
  assert.equal((await admin('冲红', 1, 14, 'RED123', red, '退货')).code, 200)
  assert.equal(book().invoiced, 0)
  assert.equal(book().unbilled, 88000)
  assert.equal(book().requests[0].stage, '已冲红')
  assert.deepEqual(await (await buyer('invoiceFile=1&red=1')).arrayBuffer(), await red.arrayBuffer())
  assert.deepEqual(await (await buyer('invoiceFile=1')).arrayBuffer(), await one.arrayBuffer())
  assert.equal(customerInvoice(db, id, form('880', 1)).code, 200)
})
