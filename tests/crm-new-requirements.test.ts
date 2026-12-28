import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { active, initial, quote, type Catalog, type Contact } from '../lib/catalog.ts'
import { openStore, place } from '../server/orders.ts'
import { current } from '../server/catalog.ts'
import { confirmDeal, createCampaign, customerDetail, generateMarketingCalendar, joinMembership, listCampaigns, listMemberships, listPromotionAssets, membershipForUser, reviewPromotionAsset, savePromotionAsset, togglePromotionAssetFavorite, updateSelfService, updateCampaign, createFollowupDraft, updateDraft, setMessageConsent, sendDraft } from '../server/crm.ts'
import { channelMonitoring, channelReceipt, listChannelQueue, notificationProviderConfiguration, retryChannelAlerts, retryChannelJob, sendChannelFailureAlert, sendChannelNotification, testChannelProvider, testNotificationProvider } from '../server/channels.ts'

function store(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'assamica-new-p0-')), db = openStore(dir)
  t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }) })
  return db
}

function inquiry(book: Catalog, attribution?: any) {
  const draft = initial(book)
  draft.quantity = 20
  const config = active(draft)
  const contact: Contact = { name: '推广采购人', address: 'buyer@example.com', date: '', sample: false, note: '', inquiry: { mode: '现款换包装', scope: '内外包装', purpose: '企业礼赠', brand: '推广企业', city: '昆明', quantity: 20, form: 'cake' } }
  return { config, contact, confirmed: true as const, key: randomUUID(), expectedFen: quote(config, book).total, edition: book.edition, attribution }
}

test('推广资料库自动去重，活动可审核并生成来源链接', (t) => {
  const db = store(t)
  const asset = savePromotionAsset(db, { title: '企业茶礼案例', platform: '微信公众号', sourceUrl: 'https://example.org/case', audience: '企业采购', entryPoint: '案例栏目', content: '只记录可核实内容' }) as any
  assert.equal(asset.code, 201)
  assert.equal(savePromotionAsset(db, { title: '重复案例', platform: '微信公众号', sourceUrl: 'https://example.org/case' }).code, 409)
  assert.equal(togglePromotionAssetFavorite(db, { id: asset.id, favorite: true }).code, 200)
  assert.equal((listPromotionAssets(db, { platform: '微信公众号' }) as any[])[0].favorite, 1)
  const campaign: any = createCampaign(db, { name: '昆明企业茶礼试饮', channel: '展会', product: '鲜普活茶', audience: '行政采购', goal: '获得有效询价', assetIds: [asset.id] })
  assert.equal(campaign.code, 201)
  assert.match(campaign.campaign.link, /src=/)
  assert.equal(updateCampaign(db, { id: campaign.campaign.id, action: 'submit' }).code, 200)
  assert.equal(updateCampaign(db, { id: campaign.campaign.id, action: 'approve', reviewedBy: '销售' }).code, 409)
  assert.equal(reviewPromotionAsset(db, { id: asset.id, status: 'verified', reviewer: '销售' }).code, 200)
  assert.equal(updateCampaign(db, { id: campaign.campaign.id, action: 'approve', reviewedBy: '销售' }).code, 200)
  assert.equal((listCampaigns(db) as any[])[0].status, 'approved')
})

test('活动来源写入询价和企业首触点，会员状态与自助资料可持久化', (t) => {
  const db = store(t), campaign: any = createCampaign(db, { name: '小红书试饮', channel: '小红书', goal: '获取试饮报名' })
  updateCampaign(db, { id: campaign.campaign.id, action: 'submit' })
  updateCampaign(db, { id: campaign.campaign.id, action: 'approve', reviewedBy: '销售' })
  const order: any = place(db, inquiry(current(db), { sourceToken: campaign.campaign.sourceToken }), 'account-1')
  assert.equal(order.code, 201)
  const linked = db.prepare('SELECT sourceChannel,campaignId,sourceToken FROM crmOrders WHERE orderId=?').get(order.id) as any
  assert.equal(linked.sourceChannel, '小红书')
  assert.equal(linked.campaignId, campaign.campaign.id)
  const company = db.prepare('SELECT firstSourceChannel,firstCampaignId FROM crmCompanies').get() as any
  assert.equal(company.firstSourceChannel, '小红书')
  const joined: any = joinMembership(db, { userId: 'account-1', role: 'tea', acceptedRules: true })
  assert.equal(joined.status, 'active')
  assert.equal(updateSelfService(db, { userId: 'account-1', address: '昆明市五华区测试路 1 号', deliveryPreference: '快递' }).code, 200)
  const self: any = membershipForUser(db, 'account-1')
  assert.equal(self.contact.deliveryPreference, '快递')
  assert.equal(self.memberships[0].status, 'active')
  assert.equal((listMemberships(db) as any[]).length, 1)
})

test('P1 节日运营参数写入任务，客户档案返回统一时间线', (t) => {
  const db = store(t), order: any = place(db, inquiry(current(db)))
  db.prepare("UPDATE mail SET status='accepted' WHERE id=?").run(order.id)
  db.prepare('UPDATE crmOrders SET demo=0 WHERE orderId=?').run(order.id)
  confirmDeal(db, { orderId: order.id, confirmed: true, amount: 100000 })
  const result: any = generateMarketingCalendar(db, { holiday: '中秋礼盒', holidayDate: '2099-09-10', now: Date.parse('2099-06-01T09:00:00+08:00'), region: '昆明', stockCycleDays: 12, budgetFen: 500000, customerPreference: '偏好熟茶与快递', owner: '阿明', deadline: '2099-08-20' })
  assert.equal(result.created, 6)
  const task: any = db.prepare('SELECT region,stockCycleDays,budgetFen,customerPreference,owner,deadline FROM crmTasks LIMIT 1').get()
  assert.equal(task.region, '昆明')
  assert.equal(task.stockCycleDays, 12)
  assert.equal(task.budgetFen, 500000)
  assert.equal(task.owner, '阿明')
  assert.match(task.customerPreference, /熟茶/)
  const relation: any = db.prepare('SELECT companyId FROM crmOrders WHERE orderId=?').get(order.id)
  const detail: any = customerDetail(db, relation.companyId)
  assert.ok(detail.timeline.some((item: any) => item.event === 'inquiry_submitted'))
  assert.ok(detail.timeline.some((item: any) => item.event === 'deal_confirmed'))
  assert.ok(detail.timeline.some((item: any) => item.event === 'calendar_task_created'))
})

test('审核后的渠道任务进入幂等 outbox，未审核仍被拦截', async (t) => {
  const db = store(t), order: any = place(db, inquiry(current(db)))
  const relation: any = db.prepare('SELECT companyId,contactId FROM crmOrders WHERE orderId=?').get(order.id)
  const taskId = randomUUID()
  db.prepare('INSERT INTO crmTasks(id,companyId,contactId,orderId,scenario,year,stage,dueAt,trigger,suggestion,uniqueKey,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(taskId, relation.companyId, relation.contactId, order.id, '测试', 2099, '测试', Date.now(), '依据', '动作', randomUUID(), Date.now(), Date.now())
  const draft: any = createFollowupDraft(db, { taskId, kind: 'repurchase' })
  assert.equal(sendDraft(db, { draftId: draft.id, channel: 'sms', category: 'marketing' }).reason, 'review_missing')
  updateDraft(db, { id: draft.id, action: 'review', reviewedBy: '销售' })
  setMessageConsent(db, { contactId: relation.contactId, channel: 'sms', category: 'marketing', granted: true, source: '客户授权' })
  const oldLive = process.env.CRM_LIVE_MESSAGING, oldUrl = process.env.ASSAMICA_SMS_URL, oldKey = process.env.ASSAMICA_SMS_KEY
  process.env.CRM_LIVE_MESSAGING = '1'; process.env.ASSAMICA_SMS_URL = 'https://sms.example.test/send'; process.env.ASSAMICA_SMS_KEY = 'test-key'
  try {
    const first: any = sendDraft(db, { draftId: draft.id, channel: 'sms', category: 'marketing' })
    const second: any = sendDraft(db, { draftId: draft.id, channel: 'sms', category: 'marketing' })
    assert.equal(first.status, 'queued')
    assert.equal(second.queueId, first.queueId)
    assert.equal((listChannelQueue(db, 'queued') as any[]).length, 1)
    const monitoring: any = channelMonitoring(db)
    assert.equal(monitoring.channels.length, 4)
    assert.equal(monitoring.channels.find((item: any) => item.channel === 'sms').queued, 1)
    assert.equal(notificationProviderConfiguration().length, 4)
    assert.equal((await testNotificationProvider(db, 'feishu')).reason, 'notification_not_configured')
    assert.equal((await testChannelProvider('email')).reason, 'provider_not_configured')
    db.prepare("UPDATE crmChannelOutbox SET status='failed',attempts=3,lastError='测试失败' WHERE id=?").run(first.queueId)
    db.prepare("UPDATE crmDrafts SET status='failed' WHERE id=?").run(draft.id)
    assert.equal((await sendChannelFailureAlert(db, first.queueId)).status, 'blocked')
    await retryChannelAlerts(db)
    assert.equal((db.prepare('SELECT attempts FROM crmChannelAlerts WHERE queueId=?').get(first.queueId) as any).attempts, 2)
    const retried: any = retryChannelJob(db, first.queueId)
    assert.equal(retried.status, 'queued')
    assert.equal((db.prepare('SELECT attempts FROM crmChannelOutbox WHERE id=?').get(first.queueId) as any).attempts, 0)
    assert.equal((await sendChannelNotification(db, { event: 'provider_test', channel: 'sms', queueId: first.queueId, data: { status: 'ok' } })).status, 'blocked')
    assert.equal(channelReceipt(db, { queueId: first.queueId, result: 'delivered', providerMessageId: 'provider-1' }).status, 'delivered')
    assert.equal(channelReceipt(db, { queueId: first.queueId, result: 'delivered', providerMessageId: 'provider-1' }).idempotent, true)
    assert.equal(channelReceipt(db, { queueId: first.queueId, result: 'failed', providerMessageId: 'provider-2' }).reason, 'provider_message_mismatch')
  } finally {
    if (oldLive === undefined) delete process.env.CRM_LIVE_MESSAGING; else process.env.CRM_LIVE_MESSAGING = oldLive
    if (oldUrl === undefined) delete process.env.ASSAMICA_SMS_URL; else process.env.ASSAMICA_SMS_URL = oldUrl
    if (oldKey === undefined) delete process.env.ASSAMICA_SMS_KEY; else process.env.ASSAMICA_SMS_KEY = oldKey
  }
})
