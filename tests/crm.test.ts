import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { active, initial, quote, type Catalog, type Contact } from '../lib/catalog.ts'
import { openStore, place } from '../server/orders.ts'
import { current } from '../server/catalog.ts'
import { linkOrder, confirmDeal, createRepeatDraft, generateFollowupTasks, generateMarketingCalendar, seedDemoHistory, listTasks, createFollowupDraft, updateDraft, updateTask, previewImport, commitImport, rollbackImport, dashboard, saveAssetAuthorization, attachRepeatOrder, addBrandAsset, setMessageConsent, recordMessageResult, sendDraft, createOffer, approveOffer, quoteOffer, segments, setSegmentOverride, marketingCalendar } from '../server/crm.ts'

function input(book: Catalog, quantity = 20) {
  const draft = initial(book)
  draft.quantity = quantity
  const config = active(draft)
  const contact: Contact = { name: '王经理', address: 'buyer@example.com', date: '', sample: false, note: '', inquiry: { mode: '现款换包装', scope: '内外包装', purpose: '商务礼', brand: '松石科技', city: '昆明', quantity, form: 'cake' } }
  return { config, contact, confirmed: true as const, key: randomUUID(), expectedFen: quote(config, book).total, edition: book.edition }
}
function store(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-crm-')), db = openStore(dir)
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }) })
  return db
}

test('CRM-P0 · 提交幂等、成交确认前不计入成交额，重复确认不增加档案', (t) => {
  const db = store(t), first = place(db, input((awaitCatalog(db))))
  assert.equal(first.code, 201)
  const id = String(first.id)
  const linked = linkOrder(db, id)
  assert.equal(linked.created, false)
  assert.equal(db.prepare('SELECT count(*) AS n FROM crmCompanies').get()!.n, 1)
  assert.equal(db.prepare("SELECT count(*) AS n FROM crmOrders WHERE dealStatus='won'").get()!.n, 0)
  assert.equal(confirmDeal(db, { orderId: id, confirmed: false }).code, 422)
  assert.equal(confirmDeal(db, { orderId: id, confirmed: true, amount: 123400 }).code, 200)
  assert.equal(confirmDeal(db, { orderId: id, confirmed: true, amount: 123400 }).code, 200)
  assert.equal(db.prepare("SELECT count(*) AS n FROM crmOrders WHERE dealStatus='won'").get()!.n, 1)
})

test('CRM-P0 · 节日前提醒按企业、场景和年度去重，可完成并起草预览话术', (t) => {
  const db = store(t), order = place(db, input(awaitCatalog(db)))
  const id = String(order.id)
  db.prepare("UPDATE mail SET status='accepted' WHERE id=?").run(id)
  db.prepare('UPDATE crmOrders SET demo=0 WHERE orderId=?').run(id)
  confirmDeal(db, { orderId: id, confirmed: true, amount: 100000 })
  const date = '2099-09-10'
  assert.equal(generateFollowupTasks(db, { holiday: '中秋', holidayDate: date, leadDays: 60 }).created, 1)
  assert.equal(generateFollowupTasks(db, { holiday: '中秋', holidayDate: date, leadDays: 60 }).created, 0)
  const tasks = listTasks(db) as any[]
  assert.equal(tasks.length, 1)
  const draft = createFollowupDraft(db, { taskId: tasks[0].id, kind: 'repurchase' })
  assert.equal(draft.code, 201)
  assert.match(String(draft.body), /此前|去年/)
  assert.equal(updateTask(db, { id: tasks[0].id, action: 'complete', result: '已回访' }).status, 'done')
})

test('CRM-P0 · 复购草稿重新核价，未授权资产不能静默复用，确认后关联独立新单', (t) => {
  const db = store(t), oldOrder = place(db, input(awaitCatalog(db)))
  const oldId = String(oldOrder.id)
  confirmDeal(db, { orderId: oldId, confirmed: true, amount: 100000 })
  const draft: any = createRepeatDraft(db, { sourceOrderId: oldId, mode: 'as-is' })
  assert.equal(draft.code, 201)
  assert.ok((draft.flags as any[]).some((f) => f.field === '品牌资产'))
  const relation = db.prepare('SELECT companyId FROM crmOrders WHERE orderId=?').get(oldId) as any
  addBrandAsset(db, { companyId: String(relation.companyId), orderId: oldId, kind: 'logo', body: { name: '松石科技 Logo' }, status: 'pending' })
  const asset = db.prepare("SELECT id FROM crmAssets WHERE orderId=?").get(oldId) as any
  assert.equal(saveAssetAuthorization(db, { assetId: String(asset.id), status: 'approved' }).code, 200)
  const refreshed: any = createRepeatDraft(db, { sourceOrderId: oldId, mode: 'refresh' })
  assert.equal(refreshed.code, 201)
  assert.ok((refreshed.assets as any[]).length >= 1)
  const newOrder = place(db, input(awaitCatalog(db), 30))
  assert.equal(newOrder.code, 201)
  linkOrder(db, String(newOrder.id))
  const attached = attachRepeatOrder(db, { draftId: String(refreshed.id), orderId: String(newOrder.id) })
  assert.equal(attached.code, 200)
  assert.equal(db.prepare('SELECT repeatSourceId FROM crmOrders WHERE orderId=?').get(String(newOrder.id))!.repeatSourceId, oldId)
})

test('CRM-P0 · 历史导入可预览、去重、提交并回滚', (t) => {
  const db = store(t), order = place(db, input(awaitCatalog(db))), id = String(order.id)
  db.prepare('DELETE FROM crmOrders').run()
  const preview = previewImport(db, [{ orderId: id, companyName: '松石科技' }, { orderId: id, companyName: '松石科技' }])
  assert.equal(preview.code, 200)
  assert.equal((preview.counts as any).importable, 1)
  const committed = commitImport(db, String(preview.runId))
  assert.equal(committed.linked, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM crmOrders').get()!.n, 1)
  assert.equal(rollbackImport(db, String(preview.runId)).code, 200)
  assert.equal(db.prepare('SELECT count(*) AS n FROM crmOrders').get()!.n, 0)
})

test('CRM-P0 · 零分母指标显示 null，演示数据与真实数据隔离', (t) => {
  const db = store(t)
  const result = dashboard(db)
  assert.equal(result.followupCompletionRate, null)
  assert.equal(result.repeatPlanInquiryRate, null)
  assert.equal(result.repeatDealRate, null)
  assert.equal(result.repeatDealAmount, 0)
})

test('CRM-P0 · 未授权消息阻止外发，渠道未配置时不计真实送达', (t) => {
  const db = store(t), order = place(db, input(awaitCatalog(db))), id = String(order.id)
  const taskId = randomUUID(), relation = db.prepare('SELECT companyId,contactId FROM crmOrders WHERE orderId=?').get(id) as any
  db.prepare('INSERT INTO crmTasks(id,companyId,contactId,orderId,scenario,year,stage,dueAt,trigger,suggestion,uniqueKey,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(taskId, relation.companyId, relation.contactId, id, '测试', 2099, '测试', Date.now(), '测试依据', '测试动作', randomUUID(), Date.now(), Date.now())
  const draft: any = createFollowupDraft(db, { taskId, kind: 'repurchase' })
  assert.equal(sendDraft(db, { draftId: draft.id, channel: 'email', category: 'marketing' }).reason, 'review_missing')
  assert.equal(updateDraft(db, { id: draft.id, action: 'review', reviewedBy: '测试销售' }).code, 200)
  assert.equal(sendDraft(db, { draftId: draft.id, channel: 'email', category: 'marketing' }).reason, 'consent_missing')
  setMessageConsent(db, { contactId: relation.contactId, channel: 'email', category: 'marketing', granted: true, source: '测试授权' })
  assert.equal(sendDraft(db, { draftId: draft.id, channel: 'email', category: 'marketing' }).reason, 'channel_not_configured')
  assert.equal(recordMessageResult(db, { draftId: draft.id, result: 'delivered', simulated: true }).status, 'delivered')
  assert.equal(recordMessageResult(db, { draftId: draft.id, result: 'unsubscribed', simulated: true }).status, 'unsubscribed')
  assert.equal((db.prepare('SELECT marketingStatus FROM crmContacts WHERE id=?').get(relation.contactId) as any).marketingStatus, 'unsubscribed')
})

test('CRM 演示 · 预览单可标记为历史成交并生成隔离的复购提醒', (t) => {
  const db = store(t), order = place(db, input(awaitCatalog(db))), id = String(order.id)
  const seeded: any = seedDemoHistory(db, { holidayDate: '2099-09-10' })
  assert.equal(seeded.code, 200)
  assert.equal(seeded.demo, true)
  assert.equal((db.prepare('SELECT dealStatus, demo FROM crmOrders WHERE orderId=?').get(id) as any).dealStatus, 'won')
  assert.equal(generateFollowupTasks(db, { holiday: '中秋', holidayDate: '2099-09-10', leadDays: 60 }).created, 0)
  assert.equal(generateFollowupTasks(db, { holiday: '中秋', holidayDate: '2099-09-10', leadDays: 60, demo: true }).created, 1)
})

test('CRM-P1 · 优惠规则必须审核，门槛和有效期由服务端确定性校验', (t) => {
  const db = store(t), from = Date.now() - 1000, to = Date.now() + 86400000
  const offer: any = createOffer(db, { name: '中秋企业茶礼', discountPercent: 95, minFen: 10000, validFrom: from, validTo: to, maxUses: 2 })
  assert.equal(offer.code, 201)
  assert.equal(quoteOffer(db, { id: offer.id, amountFen: 20000 }).code, 409)
  assert.equal(approveOffer(db, { id: offer.id, approvedBy: '销售' }).code, 200)
  const quote: any = quoteOffer(db, { id: offer.id, amountFen: 20000 })
  assert.equal(quote.code, 200)
  assert.equal(quote.discountFen, 1000)
  assert.equal(quote.payableFen, 19000)
  assert.equal(quoteOffer(db, { id: offer.id, amountFen: 5000 }).code, 409)
})

test('CRM-P1 · 客户分层给出事实依据，人工标记可保留', (t) => {
  const db = store(t), order = place(db, input(awaitCatalog(db))), id = String(order.id)
  db.prepare('UPDATE crmOrders SET demo=0 WHERE orderId=?').run(id)
  const before = segments(db) as any[]
  assert.equal(before[0].segment, '高意向未成交')
  assert.match(String(before[0].basis), /询价/)
  assert.equal(setSegmentOverride(db, { companyId: before[0].id, segment: '流失风险', basis: '销售复核' }).code, 200)
  const after = segments(db) as any[]
  assert.equal(after[0].segment, '流失风险')
  assert.equal(after[0].manual, true)
})

test('CRM-P1 · 节日营销日历按阶段倒排且重复运行不重复建任务', (t) => {
  const db = store(t), order = place(db, input(awaitCatalog(db))), id = String(order.id)
  db.prepare("UPDATE mail SET status='accepted' WHERE id=?").run(id)
  db.prepare('UPDATE crmOrders SET demo=0 WHERE orderId=?').run(id)
  confirmDeal(db, { orderId: id, confirmed: true, amount: 200000 })
  const date = '2099-09-10'
  const first = generateMarketingCalendar(db, { holiday: '中秋', holidayDate: date, now: Date.parse('2099-06-01T09:00:00+08:00') })
  assert.equal(first.created, 6)
  const second = generateMarketingCalendar(db, { holiday: '中秋', holidayDate: date, now: Date.parse('2099-06-01T09:00:00+08:00') })
  assert.equal(second.created, 0)
  assert.equal(marketingCalendar(db, 2099).length, 6)
  assert.ok(marketingCalendar(db, 2099).some((row: any) => row.stage === '节前45天'))
})

function awaitCatalog(db: any): Catalog { return current(db) }

