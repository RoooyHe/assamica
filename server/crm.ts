import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { current } from './catalog.ts'
import { quote, type Catalog, type Config } from '../lib/catalog.ts'

/**
 * CRM storage is deliberately separate from the order tables.  A CRM record is
 * an operational projection of a submitted order and never replaces the order
 * snapshot used for pricing, production or customer access.
 */
export function initCrm(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS crmCompanies(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, industry TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
      accountUserId TEXT, verified INTEGER NOT NULL DEFAULT 0, segment TEXT NOT NULL DEFAULT '', segmentBasis TEXT NOT NULL DEFAULT '',
      segmentUpdated INTEGER, segmentManual INTEGER NOT NULL DEFAULT 0,
      firstSourceChannel TEXT, firstCampaignId TEXT, firstSourceToken TEXT, firstSourceAt INTEGER,
      created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS crmCompanyAccount ON crmCompanies(accountUserId) WHERE accountUserId IS NOT NULL;
    CREATE TABLE IF NOT EXISTS crmContacts(
      id TEXT PRIMARY KEY, companyId TEXT NOT NULL REFERENCES crmCompanies(id), userId TEXT,
      name TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
      deliveryPreference TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', wechatId TEXT NOT NULL DEFAULT '',
      marketingStatus TEXT NOT NULL DEFAULT 'unknown', marketingUpdated INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmOrders(
      orderId TEXT PRIMARY KEY REFERENCES orders(id), companyId TEXT NOT NULL REFERENCES crmCompanies(id),
      contactId TEXT NOT NULL REFERENCES crmContacts(id), stage TEXT NOT NULL DEFAULT 'prospect',
      dealStatus TEXT NOT NULL DEFAULT 'unconfirmed', dealAmount INTEGER, dealAt INTEGER,
      repeatSourceId TEXT REFERENCES orders(id), demo INTEGER NOT NULL DEFAULT 0,
      sourceChannel TEXT, campaignId TEXT, sourceToken TEXT, activityId TEXT, attributedAt INTEGER,
      linkedAt INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS crmOrdersCompany ON crmOrders(companyId,linkedAt);
    CREATE TABLE IF NOT EXISTS crmAssets(
      id TEXT PRIMARY KEY, companyId TEXT NOT NULL REFERENCES crmCompanies(id), orderId TEXT REFERENCES orders(id),
      kind TEXT NOT NULL, body TEXT NOT NULL, authorizationStatus TEXT NOT NULL DEFAULT 'pending',
      expiresAt INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmTasks(
      id TEXT PRIMARY KEY, companyId TEXT NOT NULL REFERENCES crmCompanies(id), contactId TEXT REFERENCES crmContacts(id),
      orderId TEXT REFERENCES orders(id), scenario TEXT NOT NULL, year INTEGER NOT NULL, stage TEXT NOT NULL,
      dueAt INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', trigger TEXT NOT NULL, suggestion TEXT NOT NULL,
      owner TEXT NOT NULL DEFAULT '', lastResult TEXT NOT NULL DEFAULT '', demo INTEGER NOT NULL DEFAULT 0,
      region TEXT NOT NULL DEFAULT '', stockCycleDays INTEGER NOT NULL DEFAULT 0, budgetFen INTEGER NOT NULL DEFAULT 0,
      customerPreference TEXT NOT NULL DEFAULT '', deadline TEXT NOT NULL DEFAULT '', uniqueKey TEXT NOT NULL UNIQUE,
      created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS crmTasksDue ON crmTasks(status,dueAt);
    CREATE TABLE IF NOT EXISTS crmDrafts(
      id TEXT PRIMARY KEY, taskId TEXT REFERENCES crmTasks(id), companyId TEXT NOT NULL REFERENCES crmCompanies(id),
      contactId TEXT REFERENCES crmContacts(id), kind TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'preview',
      body TEXT NOT NULL, evidence TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
      scheduledAt INTEGER, reviewedBy TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmRepeatDrafts(
      id TEXT PRIMARY KEY, sourceOrderId TEXT NOT NULL REFERENCES orders(id), companyId TEXT NOT NULL REFERENCES crmCompanies(id),
      mode TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft', created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmConsents(
      contactId TEXT NOT NULL REFERENCES crmContacts(id), channel TEXT NOT NULL, category TEXT NOT NULL,
      granted INTEGER NOT NULL, source TEXT NOT NULL, changedAt INTEGER NOT NULL, PRIMARY KEY(contactId,channel,category)
    );
    CREATE TABLE IF NOT EXISTS crmOffers(
      id TEXT PRIMARY KEY, companyId TEXT REFERENCES crmCompanies(id), name TEXT NOT NULL,
      discountPercent INTEGER NOT NULL CHECK(discountPercent BETWEEN 1 AND 99), minFen INTEGER NOT NULL DEFAULT 0,
      validFrom INTEGER NOT NULL, validTo INTEGER NOT NULL, maxUses INTEGER NOT NULL DEFAULT 1, usedCount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft', approvedBy TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmEvents(
      id INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT NOT NULL, companyId TEXT, contactId TEXT, orderId TEXT,
      taskId TEXT, repeatDraftId TEXT, demo INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS crmEventsTime ON crmEvents(event,created);
    CREATE TABLE IF NOT EXISTS crmImportRuns(
      id TEXT PRIMARY KEY, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'preview', created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmImportLinks(
      runId TEXT NOT NULL REFERENCES crmImportRuns(id), orderId TEXT NOT NULL REFERENCES orders(id),
      companyId TEXT, createdCompany INTEGER NOT NULL DEFAULT 0, createdLink INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(runId,orderId)
    );
    CREATE TABLE IF NOT EXISTS crmPromotionAssets(
      id TEXT PRIMARY KEY, title TEXT NOT NULL, platform TEXT NOT NULL, sourceType TEXT NOT NULL DEFAULT '公开案例',
      sourceUrl TEXT NOT NULL DEFAULT '', collectedAt TEXT NOT NULL DEFAULT '', audience TEXT NOT NULL DEFAULT '',
      entryPoint TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '', verificationStatus TEXT NOT NULL DEFAULT 'pending',
      favorite INTEGER NOT NULL DEFAULT 0, dedupeKey TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmCampaigns(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL, product TEXT NOT NULL DEFAULT '',
      audience TEXT NOT NULL DEFAULT '', budgetFen INTEGER NOT NULL DEFAULT 0, goal TEXT NOT NULL DEFAULT '',
      startAt TEXT NOT NULL DEFAULT '', endAt TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft',
      version INTEGER NOT NULL DEFAULT 1, reviewedBy TEXT, reviewedAt INTEGER, sourceToken TEXT NOT NULL UNIQUE,
      created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmCampaignAssets(
      campaignId TEXT NOT NULL REFERENCES crmCampaigns(id), assetId TEXT NOT NULL REFERENCES crmPromotionAssets(id),
      PRIMARY KEY(campaignId,assetId)
    );
    CREATE TABLE IF NOT EXISTS crmMembershipRules(
      role TEXT PRIMARY KEY, benefits TEXT NOT NULL, quota INTEGER NOT NULL DEFAULT 0, validityDays INTEGER NOT NULL DEFAULT 365,
      updated INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS crmMemberships(
      id TEXT PRIMARY KEY, companyId TEXT NOT NULL REFERENCES crmCompanies(id), contactId TEXT NOT NULL REFERENCES crmContacts(id),
      role TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', acceptedRules INTEGER NOT NULL DEFAULT 0,
      benefits TEXT NOT NULL DEFAULT '[]', quota INTEGER NOT NULL DEFAULT 0, usedQuota INTEGER NOT NULL DEFAULT 0,
      validFrom INTEGER, validTo INTEGER, verifiedBy TEXT, verifiedAt INTEGER, created INTEGER NOT NULL, updated INTEGER NOT NULL,
      UNIQUE(contactId,role)
    );
    CREATE TABLE IF NOT EXISTS crmChannelOutbox(
      id TEXT PRIMARY KEY, draftId TEXT NOT NULL REFERENCES crmDrafts(id), channel TEXT NOT NULL, category TEXT NOT NULL,
      payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0,
      nextAttemptAt INTEGER NOT NULL, providerMessageId TEXT, lastError TEXT NOT NULL DEFAULT '',
      created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE(draftId,channel,category)
    );
    CREATE INDEX IF NOT EXISTS crmChannelOutboxDue ON crmChannelOutbox(status,nextAttemptAt);
    CREATE TABLE IF NOT EXISTS crmChannelAlerts(
      id TEXT PRIMARY KEY, queueId TEXT NOT NULL REFERENCES crmChannelOutbox(id), status TEXT NOT NULL DEFAULT 'pending',
      body TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, lastError TEXT NOT NULL DEFAULT '',
      created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE(queueId)
    );
    CREATE TABLE IF NOT EXISTS crmChannelNotifications(
      id TEXT PRIMARY KEY, event TEXT NOT NULL, queueId TEXT, channel TEXT NOT NULL, provider TEXT NOT NULL DEFAULT 'webhook', status TEXT NOT NULL DEFAULT 'pending',
      body TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, lastError TEXT NOT NULL DEFAULT '',
      created INTEGER NOT NULL, updated INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS crmChannelNotificationsTime ON crmChannelNotifications(updated);
  `)
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmChannelNotifications') WHERE name='provider'").get()) db.exec("ALTER TABLE crmChannelNotifications ADD COLUMN provider TEXT NOT NULL DEFAULT 'webhook'")
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmTasks') WHERE name='demo'").get()) db.exec('ALTER TABLE crmTasks ADD COLUMN demo INTEGER NOT NULL DEFAULT 0')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='segment'").get()) db.exec("ALTER TABLE crmCompanies ADD COLUMN segment TEXT NOT NULL DEFAULT ''")
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='segmentBasis'").get()) db.exec("ALTER TABLE crmCompanies ADD COLUMN segmentBasis TEXT NOT NULL DEFAULT ''")
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='segmentUpdated'").get()) db.exec('ALTER TABLE crmCompanies ADD COLUMN segmentUpdated INTEGER')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='segmentManual'").get()) db.exec('ALTER TABLE crmCompanies ADD COLUMN segmentManual INTEGER NOT NULL DEFAULT 0')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='firstSourceChannel'").get()) db.exec('ALTER TABLE crmCompanies ADD COLUMN firstSourceChannel TEXT')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='firstCampaignId'").get()) db.exec('ALTER TABLE crmCompanies ADD COLUMN firstCampaignId TEXT')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='firstSourceToken'").get()) db.exec('ALTER TABLE crmCompanies ADD COLUMN firstSourceToken TEXT')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmCompanies') WHERE name='firstSourceAt'").get()) db.exec('ALTER TABLE crmCompanies ADD COLUMN firstSourceAt INTEGER')
  if (!db.prepare("SELECT 1 FROM pragma_table_info('crmContacts') WHERE name='deliveryPreference'").get()) db.exec("ALTER TABLE crmContacts ADD COLUMN deliveryPreference TEXT NOT NULL DEFAULT ''")
  for (const [column, sql] of [
    ['email', "ALTER TABLE crmContacts ADD COLUMN email TEXT NOT NULL DEFAULT ''"],
    ['phone', "ALTER TABLE crmContacts ADD COLUMN phone TEXT NOT NULL DEFAULT ''"],
    ['wechatId', "ALTER TABLE crmContacts ADD COLUMN wechatId TEXT NOT NULL DEFAULT ''"],
  ] as const) if (!db.prepare(`SELECT 1 FROM pragma_table_info('crmContacts') WHERE name='${column}'`).get()) db.exec(sql)
  for (const [table, column, sql] of [
    ['crmOrders', 'sourceChannel', 'ALTER TABLE crmOrders ADD COLUMN sourceChannel TEXT'],
    ['crmOrders', 'campaignId', 'ALTER TABLE crmOrders ADD COLUMN campaignId TEXT'],
    ['crmOrders', 'sourceToken', 'ALTER TABLE crmOrders ADD COLUMN sourceToken TEXT'],
    ['crmOrders', 'activityId', 'ALTER TABLE crmOrders ADD COLUMN activityId TEXT'],
    ['crmOrders', 'attributedAt', 'ALTER TABLE crmOrders ADD COLUMN attributedAt INTEGER'],
  ] as const) if (!db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name='${column}'`).get()) db.exec(sql)
  for (const [column, sql] of [
    ['region', "ALTER TABLE crmTasks ADD COLUMN region TEXT NOT NULL DEFAULT ''"],
    ['stockCycleDays', 'ALTER TABLE crmTasks ADD COLUMN stockCycleDays INTEGER NOT NULL DEFAULT 0'],
    ['budgetFen', 'ALTER TABLE crmTasks ADD COLUMN budgetFen INTEGER NOT NULL DEFAULT 0'],
    ['customerPreference', "ALTER TABLE crmTasks ADD COLUMN customerPreference TEXT NOT NULL DEFAULT ''"],
    ['deadline', "ALTER TABLE crmTasks ADD COLUMN deadline TEXT NOT NULL DEFAULT ''"],
  ] as const) if (!db.prepare(`SELECT 1 FROM pragma_table_info('crmTasks') WHERE name='${column}'`).get()) db.exec(sql)
  const ruleCount = Number(db.prepare('SELECT count(*) AS n FROM crmMembershipRules').get()!.n)
  if (!ruleCount) {
    const t = now()
    db.prepare('INSERT INTO crmMembershipRules(role,benefits,quota,validityDays,updated) VALUES(?,?,?,?,?)').run('tea', JSON.stringify(['收藏礼盒', '新品试饮']), 2, 365, t)
    db.prepare('INSERT INTO crmMembershipRules(role,benefits,quota,validityDays,updated) VALUES(?,?,?,?,?)').run('enterprise', JSON.stringify(['节前打样', '贺卡礼盒']), 1, 365, t)
  }
}

type Row = Record<string, any>
type OrderSnapshot = { request?: any; estimate?: any; sheet?: any }

function now() { return Date.now() }
function readOrder(db: DatabaseSync, orderId: string): Row | null {
  const row = db.prepare('SELECT o.id,o.snapshot,o.created,o.userId,m.status FROM orders o JOIN mail m ON m.id=o.id WHERE o.id=?').get(orderId) as Row | undefined
  if (!row) return null
  try { row.parsed = JSON.parse(String(row.snapshot)) as OrderSnapshot } catch { row.parsed = {} }
  const state = db.prepare('SELECT state FROM followup WHERE id=? ORDER BY revision DESC LIMIT 1').get(orderId) as Row | undefined
  row.state = state?.state ? String(state.state) : '待跟进'
  row.demo = String(row.status) === 'preview' ? 1 : 0
  return row
}

function event(db: DatabaseSync, name: string, values: Partial<{ companyId: string; contactId: string; orderId: string; taskId: string; repeatDraftId: string; demo: number; data: unknown }> = {}) {
  db.prepare('INSERT INTO crmEvents(event,companyId,contactId,orderId,taskId,repeatDraftId,demo,data,created) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(name, values.companyId ?? null, values.contactId ?? null, values.orderId ?? null, values.taskId ?? null,
      values.repeatDraftId ?? null, values.demo ? 1 : 0, JSON.stringify(values.data ?? {}), now())
}

function zEmail(value: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : '' }
function zPhone(value: string) { return /^\+?[\d ()-]{7,25}$/.test(value) && value.replace(/\D/g, '').length >= 7 ? value : '' }

const funnelEvents = new Set([
  'product_view', 'product_explore', 'scenario_select', 'advisor_start',
  'requirement_complete', 'design_start', 'design_save', 'plan_share',
  'inquiry_submit', 'sample_request', 'order_confirm',
])

/** Record anonymous product-funnel events with a session-scoped identifier. */
export function trackFunnelEvent(db: DatabaseSync, input: { event: string; sessionId: string; data?: unknown; demo?: boolean }) {
  initCrm(db)
  const name = String(input.event || '')
  const sessionId = String(input.sessionId || '').trim()
  if (!funnelEvents.has(name)) return { code: 422, error: '漏斗事件无效。' }
  if (!/^[a-f0-9-]{16,80}$/i.test(sessionId)) return { code: 422, error: '会话标识无效。' }
  const data = input.data && typeof input.data === 'object' ? input.data : {}
  const sourceToken = typeof (data as any).sourceToken === 'string' ? String((data as any).sourceToken).slice(0, 120) : ''
  const campaign = sourceToken ? db.prepare('SELECT id,channel FROM crmCampaigns WHERE sourceToken=?').get(sourceToken) as Row | undefined : undefined
  event(db, name, { demo: input.demo ? 1 : 0, data: { sessionId, ...(data as Record<string, unknown>), ...(campaign ? { campaignId: campaign.id, sourceChannel: campaign.channel } : {}) } })
  return { code: 201, event: name }
}

function companyForOrder(db: DatabaseSync, order: Row, input: any) {
  const request = order.parsed?.request ?? {}, inquiry = request.contact?.inquiry ?? {}
  const accountUserId = order.userId ? String(order.userId) : null
  // Only an already verified account relation is reused automatically.  A name
  // or a phone number alone is intentionally insufficient to merge companies.
  let company: Row | undefined = accountUserId
    ? db.prepare('SELECT * FROM crmCompanies WHERE accountUserId=?').get(accountUserId) as Row | undefined
    : undefined
  if (!company) {
    const id = randomUUID(), name = String(input?.companyName || inquiry.brand || '').trim() || `待核实企业 · ${String(request.contact?.name || '采购商')}`
    const city = String(input?.city || inquiry.city || '').trim()
    db.prepare('INSERT INTO crmCompanies(id,name,industry,city,accountUserId,created,updated) VALUES(?,?,?,?,?,?,?)')
      .run(id, name.slice(0, 120), String(input?.industry || ''), city.slice(0, 60), accountUserId, now(), now())
    company = db.prepare('SELECT * FROM crmCompanies WHERE id=?').get(id) as Row
  }
  const contactName = String(input?.contactName || request.contact?.name || '采购联系人').trim().slice(0, 80)
  const contactAddress = String(request.contact?.address || '').trim().slice(0, 160)
  const contactEmail = zEmail(contactAddress), contactPhone = zPhone(contactAddress)
  let contact: Row | undefined = accountUserId
    ? db.prepare('SELECT * FROM crmContacts WHERE userId=? ORDER BY updated DESC LIMIT 1').get(accountUserId) as Row | undefined
    : undefined
  if (!contact) {
    const id = randomUUID()
    db.prepare('INSERT INTO crmContacts(id,companyId,userId,name,address,email,phone,wechatId,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(id, company.id, accountUserId, contactName, contactAddress, contactEmail, contactPhone, String(request.contact?.wechatId || '').slice(0, 120), now(), now())
    contact = db.prepare('SELECT * FROM crmContacts WHERE id=?').get(id) as Row
  } else if (String(contact.companyId) !== String(company.id)) {
    // An account may be re-associated by a human later.  Do not silently move it.
    const id = randomUUID()
    db.prepare('INSERT INTO crmContacts(id,companyId,userId,name,address,email,phone,wechatId,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(id, company.id, null, contactName, contactAddress, contactEmail, contactPhone, String(request.contact?.wechatId || '').slice(0, 120), now(), now())
    contact = db.prepare('SELECT * FROM crmContacts WHERE id=?').get(id) as Row
  }
  return { company, contact, request, inquiry }
}

/** Create the CRM projection for a valid submitted inquiry. Idempotent on order id. */
export function linkOrder(db: DatabaseSync, orderId: string, input: {
  companyName?: string; industry?: string; city?: string; contactName?: string;
  attribution?: { campaignId?: string; sourceToken?: string; sourceChannel?: string; activityId?: string }
} = {}) {
  initCrm(db)
  const existing = db.prepare('SELECT * FROM crmOrders WHERE orderId=?').get(orderId) as Row | undefined
  if (existing) return { companyId: String(existing.companyId), contactId: String(existing.contactId), created: false }
  const order = readOrder(db, orderId)
  if (!order) return { error: '未找到采购单。', code: 404 }
  const { company, contact, request, inquiry } = companyForOrder(db, order, input)
  const linkedAt = now()
  const attribution = input.attribution || {}
  const sourceChannel = String(attribution.sourceChannel || '').trim().slice(0, 40) || null
  const campaignFromToken = attribution.sourceToken ? db.prepare("SELECT id,channel FROM crmCampaigns WHERE sourceToken=? AND status='approved'").get(String(attribution.sourceToken).trim()) as Row | undefined : undefined
  const campaignId = String(attribution.campaignId || campaignFromToken?.id || '').trim().slice(0, 80) || null
  const resolvedChannel = sourceChannel || String(campaignFromToken?.channel || '').slice(0, 40) || null
  const sourceToken = String(attribution.sourceToken || '').trim().slice(0, 120) || null
  const activityId = String(attribution.activityId || '').trim().slice(0, 80) || null
  db.prepare('INSERT INTO crmOrders(orderId,companyId,contactId,stage,dealStatus,demo,sourceChannel,campaignId,sourceToken,activityId,attributedAt,linkedAt,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(orderId, company.id, contact.id, 'prospect', 'unconfirmed', order.demo, resolvedChannel, campaignId, sourceToken, activityId, sourceToken || campaignId ? linkedAt : null, linkedAt, linkedAt)
  if (resolvedChannel || campaignId || sourceToken) {
    db.prepare(`UPDATE crmCompanies SET firstSourceChannel=coalesce(firstSourceChannel,?), firstCampaignId=coalesce(firstCampaignId,?), firstSourceToken=coalesce(firstSourceToken,?), firstSourceAt=coalesce(firstSourceAt,?), updated=? WHERE id=?`)
      .run(resolvedChannel, campaignId, sourceToken, linkedAt, linkedAt, company.id)
  }
  const logo = request.config?.inner?.logo
  if (logo && typeof logo === 'object') {
    db.prepare('INSERT INTO crmAssets(id,companyId,orderId,kind,body,authorizationStatus,created,updated) VALUES(?,?,?,?,?,?,?,?)')
      .run(randomUUID(), company.id, orderId, 'logo', JSON.stringify(logo), 'pending', linkedAt, linkedAt)
  }
  event(db, 'inquiry_submitted', { companyId: company.id, contactId: contact.id, orderId, demo: order.demo,
    data: { purpose: inquiry.purpose ?? null, attribution: { sourceChannel: resolvedChannel, campaignId, sourceToken, activityId } } })
  return { companyId: String(company.id), contactId: String(contact.id), created: true }
}

/** Mark a sale only after a factory user has explicitly confirmed it. */
export function confirmDeal(db: DatabaseSync, input: { orderId: string; amount?: number | null; confirmed?: boolean }) {
  initCrm(db)
  if (input.confirmed !== true) return { code: 422, error: '成交必须由厂家明确确认。' }
  const row = db.prepare('SELECT * FROM crmOrders WHERE orderId=?').get(input.orderId) as Row | undefined
  if (!row) return { code: 404, error: '该采购单尚未建立客户档案。' }
  const order = readOrder(db, input.orderId)
  if (!order) return { code: 404, error: '未找到采购单。' }
  if (order.state === '已取消') return { code: 409, error: '已取消的采购单不能确认成交。' }
  const amount = input.amount == null ? null : Math.round(Number(input.amount))
  if (amount !== null && (!Number.isInteger(amount) || amount < 0 || amount > 1000000000000)) return { code: 422, error: '成交金额无效。' }
  const t = now()
  db.prepare("UPDATE crmOrders SET dealStatus='won',stage='customer',dealAmount=?,dealAt=?,updated=? WHERE orderId=?")
    .run(amount, t, t, input.orderId)
  db.prepare('UPDATE crmCompanies SET updated=? WHERE id=?').run(t, row.companyId)
  event(db, 'deal_confirmed', { companyId: row.companyId, contactId: row.contactId, orderId: input.orderId, demo: row.demo, data: { amount } })
  return { code: 200, orderId: input.orderId, companyId: String(row.companyId), amount }
}

function holidayTimestamp(date: string | number) {
  const value = typeof date === 'number' ? date : Date.parse(date + 'T09:00:00+08:00')
  return Number.isFinite(value) ? value : null
}

export function generateFollowupTasks(db: DatabaseSync, input: { holiday?: string; holidayDate: string; leadDays?: number; now?: number; scenario?: string; demo?: boolean }) {
  initCrm(db)
  const date = holidayTimestamp(input.holidayDate)
  if (!date) return { code: 422, error: '节日日期无效。' }
  const year = new Date(date).getFullYear(), leadDays = Math.max(1, Math.min(365, Math.floor(input.leadDays ?? 60))), due = date - leadDays * 86400000
  const scenario = String(input.scenario || input.holiday || '中秋礼盒').slice(0, 80), created: string[] = []
  const demo = input.demo ? 1 : 0
  const rows = db.prepare(`SELECT c.orderId,c.companyId,c.contactId,c.demo,o.created,o.snapshot,c.dealAt FROM crmOrders c JOIN orders o ON o.id=c.orderId WHERE c.dealStatus='won' AND c.demo=?`).all(demo) as Row[]
  for (const row of rows) {
    const uniqueKey = `${row.companyId}|${scenario}|${year}|${leadDays}d|demo${demo}`
    const exists = db.prepare('SELECT id FROM crmTasks WHERE uniqueKey=?').get(uniqueKey)
    if (exists) continue
    const taskId = randomUUID(), trigger = `已核实成交单 ${row.orderId}，${scenario}前 ${leadDays} 天`, suggestion = '核对联系人和已获准品牌资产，生成节日焕新方案后交销售审核。'
    db.prepare('INSERT INTO crmTasks(id,companyId,contactId,orderId,scenario,year,stage,dueAt,status,trigger,suggestion,demo,uniqueKey,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(taskId, row.companyId, row.contactId, row.orderId, scenario, year, '节前60天', due, 'open', trigger, suggestion, row.demo ? 1 : 0, uniqueKey, now(), now())
    event(db, 'opportunity_created', { companyId: row.companyId, contactId: row.contactId, orderId: row.orderId, taskId, demo: row.demo, data: { scenario, year, leadDays } })
    created.push(taskId)
  }
  return { code: 200, created: created.length, taskIds: created, demo: Boolean(demo) }
}

/** Promote one isolated preview order into a clearly marked historical demo deal. */
export function seedDemoHistory(db: DatabaseSync, input: { holidayDate: string; amount?: number }) {
  initCrm(db)
  const holiday = holidayTimestamp(input.holidayDate)
  if (!holiday) return { code: 422, error: '节日日期无效。' }
  const row = db.prepare("SELECT c.*,o.snapshot FROM crmOrders c JOIN orders o ON o.id=c.orderId WHERE c.demo=1 ORDER BY c.linkedAt DESC LIMIT 1").get() as Row | undefined
  if (!row) return { code: 404, error: '没有可用的演示采购单，请先提交一笔标明演示模式的采购单。' }
  let snapshot: any = {}
  try { snapshot = JSON.parse(String(row.snapshot || '{}')) } catch {}
  const amount = input.amount == null ? Math.max(0, Math.round(Number(snapshot.estimate?.total || 0))) : Math.max(0, Math.round(Number(input.amount)))
  const dealAt = holiday - 365 * 86400000
  db.prepare("UPDATE crmOrders SET dealStatus='won',stage='customer',dealAmount=?,dealAt=?,updated=? WHERE orderId=?").run(amount, dealAt, now(), row.orderId)
  db.prepare('UPDATE crmCompanies SET updated=? WHERE id=?').run(now(), row.companyId)
  event(db, 'demo_deal_seeded', { companyId: row.companyId, contactId: row.contactId, orderId: row.orderId, demo: 1, data: { amount, dealAt } })
  return { code: 200, orderId: String(row.orderId), companyId: String(row.companyId), amount, dealAt, demo: true }
}

export function listTasks(db: DatabaseSync, input: { status?: string; now?: number } = {}) {
  initCrm(db)
  const currentTime = input.now ?? now(), filter = input.status && ['open', 'done', 'ignored', 'deferred'].includes(input.status) ? input.status : ''
  const rows = db.prepare(`SELECT t.*,c.name AS companyName,ct.name AS contactName FROM crmTasks t JOIN crmCompanies c ON c.id=t.companyId LEFT JOIN crmContacts ct ON ct.id=t.contactId WHERE (?='' OR t.status=?) ORDER BY CASE WHEN t.status='open' AND t.dueAt<? THEN 0 WHEN t.status='open' THEN 1 ELSE 2 END,t.dueAt LIMIT 200`).all(filter, filter, currentTime) as Row[]
  return rows.map((row) => ({ ...row, overdue: row.status === 'open' && Number(row.dueAt) < currentTime, dueAt: Number(row.dueAt), created: Number(row.created), updated: Number(row.updated) }))
}

export function updateTask(db: DatabaseSync, input: { id: string; action: 'complete' | 'defer' | 'ignore' | 'assign'; owner?: string; dueAt?: number; result?: string }) {
  initCrm(db)
  const row = db.prepare('SELECT * FROM crmTasks WHERE id=?').get(input.id) as Row | undefined
  if (!row) return { code: 404, error: '跟进任务不存在。' }
  const status = input.action === 'complete' ? 'done' : input.action === 'ignore' ? 'ignored' : input.action === 'defer' ? 'deferred' : String(row.status)
  const nextDue = input.dueAt == null ? row.dueAt : Math.max(0, Math.floor(Number(input.dueAt)))
  db.prepare('UPDATE crmTasks SET status=?,owner=coalesce(?,owner),dueAt=?,lastResult=coalesce(?,lastResult),updated=? WHERE id=?').run(status, input.owner ?? null, nextDue, input.result ?? null, now(), input.id)
  event(db, status === 'done' ? 'task_completed' : 'task_updated', { companyId: row.companyId, contactId: row.contactId, orderId: row.orderId, taskId: input.id, data: { status, result: input.result ?? '' } })
  return { code: 200, id: input.id, status }
}

function contactForCompany(db: DatabaseSync, companyId: string) {
  return db.prepare('SELECT * FROM crmContacts WHERE companyId=? ORDER BY updated DESC LIMIT 1').get(companyId) as Row | undefined
}

export function createFollowupDraft(db: DatabaseSync, input: { taskId: string; kind: 'holiday' | 'repurchase' | 'aftercare' | 'tea-care' }) {
  initCrm(db)
  const task = db.prepare('SELECT t.*,c.name AS companyName FROM crmTasks t JOIN crmCompanies c ON c.id=t.companyId WHERE t.id=?').get(input.taskId) as Row | undefined
  if (!task) return { code: 404, error: '跟进任务不存在。' }
  const contact = contactForCompany(db, String(task.companyId)), order = task.orderId ? readOrder(db, String(task.orderId)) : null
  const deal = task.orderId ? db.prepare('SELECT dealAt FROM crmOrders WHERE orderId=?').get(task.orderId) as Row | undefined : undefined
  const name = contact?.name ? String(contact.name) : '您好'
  const snapshot = order?.parsed ?? {}, quantity = snapshot.request?.config?.quantity, title = snapshot.sheet?.[0]?.rows?.[0]?.[1] || snapshot.request?.contact?.inquiry?.brand || '企业茶礼'
  const approvedAssets = db.prepare("SELECT id FROM crmAssets WHERE companyId=? AND authorizationStatus='approved' AND (expiresAt IS NULL OR expiresAt>?)").all(task.companyId, now()) as Row[]
  let body = `${name}，您好。`
  if (input.kind === 'holiday') body += '祝您节日安康，感谢您对添茶的信任。'
  else if (input.kind === 'aftercare') body += '想回访一下上次茶礼的交付体验，若有问题我们会优先跟进。'
  else if (input.kind === 'tea-care') body += '如需冲泡或保存建议，欢迎告诉我们您的使用场景。'
  else {
    const orderYear = deal?.dealAt ? new Date(Number(deal.dealAt)).getFullYear() : null
    const factual = orderYear && orderYear === Number(task.year) - 1 ? '去年同期曾采购' : '此前曾核实过'
    body += `${factual}${quantity ? quantity + '盒' : ''}${title}。${approvedAssets.length ? '可以沿用已获准的品牌设计，先对比今年方案，再按新的数量和到货时间重新估价。' : '如需复用品牌设计，请先核对资产授权，再按新的数量和到货时间重新估价。'}`
  }
  const evidence = { taskId: task.id, orderId: task.orderId, trigger: task.trigger, facts: { quantity: quantity ?? null, title, approvedAssetIds: approvedAssets.map((asset) => asset.id) }, generatedAt: now() }
  const id = randomUUID()
  db.prepare('INSERT INTO crmDrafts(id,taskId,companyId,contactId,kind,channel,body,evidence,status,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, task.id, task.companyId, contact?.id ?? null, input.kind, 'preview', body, JSON.stringify(evidence), 'draft', now(), now())
  event(db, 'message_draft_created', { companyId: task.companyId, contactId: contact?.id, orderId: task.orderId, taskId: task.id, demo: task.demo, data: { kind: input.kind } })
  return { code: 201, id, body, evidence, channel: 'preview', target: contact?.name || null, contactId: contact?.id || null, status: 'draft' }
}

export function listDrafts(db: DatabaseSync) {
  initCrm(db)
  return db.prepare(`SELECT d.id,d.taskId,d.companyId,d.contactId,d.kind,d.channel,d.body,d.evidence,d.status,d.scheduledAt,d.reviewedBy,d.created,d.updated,c.name AS companyName,ct.name AS contactName
    FROM crmDrafts d JOIN crmCompanies c ON c.id=d.companyId LEFT JOIN crmContacts ct ON ct.id=d.contactId ORDER BY d.updated DESC LIMIT 200`).all()
}

export function updateDraft(db: DatabaseSync, input: { id: string; action: 'edit' | 'review' | 'revoke' | 'result'; body?: string; reviewedBy?: string; result?: string }) {
  initCrm(db)
  const draft = db.prepare('SELECT * FROM crmDrafts WHERE id=?').get(input.id) as Row | undefined
  if (!draft) return { code: 404, error: '消息草稿不存在。' }
  const t = now()
  if (input.action === 'edit') {
    const body = String(input.body || '').trim().slice(0, 2000)
    if (!body) return { code: 422, error: '话术不能为空。' }
    db.prepare("UPDATE crmDrafts SET body=?,status='draft',reviewedBy=NULL,updated=? WHERE id=?").run(body, t, input.id)
  } else if (input.action === 'review') {
    const reviewer = String(input.reviewedBy || '').trim().slice(0, 80)
    if (!reviewer) return { code: 422, error: '请填写审核人。' }
    db.prepare("UPDATE crmDrafts SET status='reviewed',reviewedBy=?,updated=? WHERE id=? AND status='draft'").run(reviewer, t, input.id)
    event(db, 'message_reviewed', { companyId: draft.companyId, contactId: draft.contactId, taskId: draft.taskId, data: { draftId: input.id, reviewer } })
  } else if (input.action === 'revoke') {
    db.prepare("UPDATE crmDrafts SET status='revoked',updated=? WHERE id=? AND status NOT IN ('sent','delivered')").run(t, input.id)
    event(db, 'message_revoked', { companyId: draft.companyId, contactId: draft.contactId, taskId: draft.taskId, data: { draftId: input.id } })
  } else {
    const result = String(input.result || '').trim().slice(0, 300)
    if (!result) return { code: 422, error: '请记录跟进结果。' }
    db.prepare("UPDATE crmDrafts SET status='result_recorded',updated=? WHERE id=?").run(t, input.id)
    event(db, 'message_result_recorded', { companyId: draft.companyId, contactId: draft.contactId, taskId: draft.taskId, data: { draftId: input.id, result } })
  }
  return { code: 200, id: input.id, action: input.action }
}

export function setMessageConsent(db: DatabaseSync, input: { contactId: string; channel: 'wechat' | 'sms' | 'email' | 'logistics'; category: 'service' | 'holiday' | 'marketing'; granted: boolean; source: string }) {
  initCrm(db)
  if (!db.prepare('SELECT 1 FROM crmContacts WHERE id=?').get(input.contactId)) return { code: 404, error: '联系人不存在。' }
  db.prepare('INSERT INTO crmConsents(contactId,channel,category,granted,source,changedAt) VALUES(?,?,?,?,?,?) ON CONFLICT(contactId,channel,category) DO UPDATE SET granted=excluded.granted,source=excluded.source,changedAt=excluded.changedAt')
    .run(input.contactId, input.channel, input.category, input.granted ? 1 : 0, String(input.source || 'manual').slice(0, 80), now())
  return { code: 200, contactId: input.contactId, channel: input.channel, category: input.category, granted: input.granted }
}

export function createOffer(db: DatabaseSync, input: { companyId?: string | null; name: string; discountPercent: number; minFen?: number; validFrom: number; validTo: number; maxUses?: number }) {
  initCrm(db)
  const name = String(input.name || '').trim().slice(0, 80), percent = Math.floor(Number(input.discountPercent)), minFen = Math.floor(Number(input.minFen ?? 0)), from = Math.floor(Number(input.validFrom)), to = Math.floor(Number(input.validTo)), maxUses = Math.floor(Number(input.maxUses ?? 1))
  if (!name || percent < 1 || percent > 99 || minFen < 0 || !Number.isFinite(from) || !Number.isFinite(to) || to <= from || maxUses < 1 || maxUses > 100000) return { code: 422, error: '优惠规则参数无效。' }
  if (input.companyId && !db.prepare('SELECT 1 FROM crmCompanies WHERE id=?').get(input.companyId)) return { code: 404, error: '客户档案不存在。' }
  const id = randomUUID(), t = now()
  db.prepare('INSERT INTO crmOffers(id,companyId,name,discountPercent,minFen,validFrom,validTo,maxUses,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id, input.companyId ?? null, name, percent, minFen, from, to, maxUses, t, t)
  return { code: 201, id, status: 'draft' }
}

export function listOffers(db: DatabaseSync, companyId?: string) {
  initCrm(db)
  return db.prepare("SELECT * FROM crmOffers WHERE (?='' OR companyId=? OR companyId IS NULL) ORDER BY updated DESC LIMIT 200").all(companyId || '', companyId || '')
}

export function approveOffer(db: DatabaseSync, input: { id: string; approvedBy: string }) {
  initCrm(db)
  const reviewer = String(input.approvedBy || '').trim().slice(0, 80)
  if (!reviewer) return { code: 422, error: '请填写优惠审核人。' }
  const offer = db.prepare('SELECT * FROM crmOffers WHERE id=?').get(input.id) as Row | undefined
  if (!offer) return { code: 404, error: '优惠规则不存在。' }
  db.prepare("UPDATE crmOffers SET status='approved',approvedBy=?,updated=? WHERE id=?").run(reviewer, now(), input.id)
  return { code: 200, id: input.id, status: 'approved', approvedBy: reviewer }
}

export function quoteOffer(db: DatabaseSync, input: { id: string; companyId?: string | null; amountFen: number; at?: number }) {
  initCrm(db)
  const offer = db.prepare('SELECT * FROM crmOffers WHERE id=?').get(input.id) as Row | undefined
  if (!offer) return { code: 404, error: '优惠规则不存在。' }
  const amount = Math.floor(Number(input.amountFen)), at = input.at ?? now()
  if (!Number.isFinite(amount) || amount < 0) return { code: 422, error: '原价无效。' }
  if (offer.status !== 'approved') return { code: 409, error: '优惠尚未审核。' }
  if (offer.companyId && String(offer.companyId) !== String(input.companyId || '')) return { code: 403, error: '该优惠不适用于当前企业。' }
  if (at < Number(offer.validFrom) || at > Number(offer.validTo)) return { code: 409, error: '优惠已过有效期。' }
  if (Number(offer.usedCount) >= Number(offer.maxUses)) return { code: 409, error: '优惠使用次数已用完。' }
  if (amount < Number(offer.minFen)) return { code: 409, error: '采购金额未达到优惠门槛。' }
  const discount = Math.floor(amount * Number(offer.discountPercent) / 100)
  return { code: 200, offerId: input.id, originalFen: amount, discountFen: amount - discount, payableFen: discount, percent: Number(offer.discountPercent), simulated: true }
}

export function recordMessageResult(db: DatabaseSync, input: { draftId: string; result: 'delivered' | 'failed' | 'unsubscribed'; reason?: string; simulated?: boolean }) {
  initCrm(db)
  if (input.simulated !== true) return { code: 403, error: '真实渠道回执必须由渠道适配器写入。' }
  const draft = db.prepare('SELECT * FROM crmDrafts WHERE id=?').get(input.draftId) as Row | undefined
  if (!draft) return { code: 404, error: '消息草稿不存在。' }
  const status = input.result === 'delivered' ? 'delivered' : input.result === 'failed' ? 'failed' : 'unsubscribed'
  const t = now()
  db.prepare('UPDATE crmDrafts SET status=?,updated=? WHERE id=?').run(status, t, input.draftId)
  const eventName = input.result === 'delivered' ? 'message_delivered' : input.result === 'failed' ? 'message_failed' : 'unsubscribe'
  event(db, eventName, { companyId: draft.companyId, contactId: draft.contactId, taskId: draft.taskId, data: { draftId: input.draftId, reason: String(input.reason || '').slice(0, 200), simulated: true } })
  if (input.result === 'unsubscribed' && draft.contactId) {
    db.prepare("UPDATE crmContacts SET marketingStatus='unsubscribed',marketingUpdated=?,updated=? WHERE id=?").run(t, t, draft.contactId)
  }
  return { code: 200, id: input.draftId, status, simulated: true }
}

/**
 * CRM-P0 never sends a real message.  This guard is still implemented so a
 * future channel adapter cannot bypass consent, opt-out, review, or frequency
 * checks by calling the draft table directly.
 */
export function sendDraft(db: DatabaseSync, input: { draftId: string; channel?: 'wechat' | 'sms' | 'email' | 'logistics'; category?: 'service' | 'holiday' | 'marketing'; now?: number }) {
  initCrm(db)
  const draft = db.prepare('SELECT * FROM crmDrafts WHERE id=?').get(input.draftId) as Row | undefined
  if (!draft) return { code: 404, error: '消息草稿不存在。' }
  const channel = input.channel || draft.channel, category = input.category || (draft.kind === 'aftercare' ? 'service' : draft.kind === 'tea-care' ? 'service' : 'marketing')
  const contactId = draft.contactId ? String(draft.contactId) : ''
  const existing = db.prepare('SELECT id,status FROM crmChannelOutbox WHERE draftId=? AND channel=? AND category=?').get(input.draftId, channel, category) as Row | undefined
  if (existing) return { code: 202, status: existing.status, queueId: String(existing.id), simulated: false }
  const consent = contactId ? db.prepare('SELECT granted FROM crmConsents WHERE contactId=? AND channel=? AND category=?').get(contactId, channel, category) as Row | undefined : undefined
  if (draft.status !== 'reviewed') return { code: 409, error: '消息尚未经过销售审核，已阻止外发。', reason: 'review_missing' }
  if (!consent?.granted) return { code: 409, error: '缺少该渠道和消息类别的明确授权，已阻止外发。', reason: 'consent_missing' }
  const t = input.now ?? now(), recent = Number(db.prepare("SELECT count(*) AS n FROM crmEvents WHERE event='message_delivered' AND contactId=? AND created>? ").get(contactId, t - 7 * 86400000)?.n ?? 0)
  if (recent >= 3) return { code: 409, error: '已达到近 7 天消息频率上限，已阻止外发。', reason: 'frequency_limit' }
  const channelPrefix = channel === 'logistics' ? 'ASSAMICA_LOGISTICS_OUTBOUND' : `ASSAMICA_${channel.toUpperCase()}`
  const configured = process.env.CRM_LIVE_MESSAGING === '1' && (
    channel === 'email'
      ? Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM)
      : Boolean(process.env[`${channelPrefix}_URL`] && process.env[`${channelPrefix}_KEY`])
  )
  if (!configured) return { code: 409, error: '渠道未配置，当前仅支持预览，不计真实送达。', reason: 'channel_not_configured' }
  db.prepare("UPDATE crmDrafts SET channel=?,status='queued',updated=? WHERE id=? AND status='reviewed'").run(channel, t, input.draftId)
  const queueId = randomUUID()
  db.prepare('INSERT INTO crmChannelOutbox(id,draftId,channel,category,payload,nextAttemptAt,created,updated) VALUES(?,?,?,?,?,?,?,?)')
    .run(queueId, input.draftId, channel, category, JSON.stringify({ draftId: input.draftId, companyId: draft.companyId, contactId, body: draft.body }), t, t, t)
  event(db, 'message_queued', { companyId: draft.companyId, contactId, taskId: draft.taskId, data: { draftId: input.draftId, channel, category, queueId } })
  return { code: 202, status: 'queued', queueId, simulated: false }
}

function repeatFlags(config: any, book: Catalog) {
  const flags: any[] = []
  if (!config || !book.lots.some((lot) => lot.id === config.lot && lot.enabled)) flags.push({ field: '茶品批次', status: 'unavailable', message: '原批次已下架，请采购商确认替代批次。' })
  if (config?.gift && !book.templates.length) flags.push({ field: '包装模板', status: 'unavailable', message: '当前没有可用包装模板。' })
  return flags
}

export function createRepeatDraft(db: DatabaseSync, input: { sourceOrderId: string; mode?: 'as-is' | 'refresh' | 'upgrade' | 'new-flavor' }) {
  initCrm(db)
  const source = readOrder(db, input.sourceOrderId)
  if (!source) return { code: 404, error: '原订单不存在。' }
  const relation = db.prepare('SELECT * FROM crmOrders WHERE orderId=?').get(input.sourceOrderId) as Row | undefined
  if (!relation || relation.dealStatus !== 'won') return { code: 409, error: '只有厂家确认成交的订单可以发起复购。' }
  const book = current(db), request = source.parsed?.request ?? {}, config = request.config
  const mode = input.mode || 'as-is', flags = repeatFlags(config, book), assets = db.prepare("SELECT id,kind,authorizationStatus,expiresAt FROM crmAssets WHERE companyId=? AND kind='logo' ORDER BY updated DESC").all(relation.companyId) as Row[]
  const reusableAssets = assets.filter((a) => a.authorizationStatus === 'approved' && (!a.expiresAt || Number(a.expiresAt) > now()))
  let estimate: any = null
  if (!flags.length && mode !== 'new-flavor') {
    try { estimate = quote(config as Config, book) } catch { flags.push({ field: '报价', status: 'unavailable', message: '当前目录无法按原配置报价，请重新选择。' }) }
  } else if (mode === 'new-flavor') flags.push({ field: '报价', status: 'invalidated', message: '新口味研发会使原报价失效，需重新核实茶样、费用和交期。' })
  if (!reusableAssets.length) flags.push({ field: '品牌资产', status: 'needs-confirmation', message: '没有可复用的已授权 Logo，请补交或重新授权。' })
  const body = { sourceOrderId: input.sourceOrderId, mode, request, config, estimate, flags, assets: reusableAssets.map((a) => ({ id: a.id, kind: a.kind })), createdFromEdition: book.edition }
  const id = randomUUID()
  db.prepare('INSERT INTO crmRepeatDrafts(id,sourceOrderId,companyId,mode,body,created,updated) VALUES(?,?,?,?,?,?,?)').run(id, input.sourceOrderId, relation.companyId, mode, JSON.stringify(body), now(), now())
  event(db, 'repeat_draft_created', { companyId: relation.companyId, orderId: input.sourceOrderId, repeatDraftId: id, demo: relation.demo, data: { mode } })
  event(db, 'repeat_plan_viewed', { companyId: relation.companyId, orderId: input.sourceOrderId, repeatDraftId: id, demo: relation.demo, data: { mode } })
  return { code: 201, id, ...body }
}

export function attachRepeatOrder(db: DatabaseSync, input: { draftId: string; orderId: string }) {
  initCrm(db)
  const draft = db.prepare('SELECT * FROM crmRepeatDrafts WHERE id=?').get(input.draftId) as Row | undefined
  const order = db.prepare('SELECT * FROM crmOrders WHERE orderId=?').get(input.orderId) as Row | undefined
  if (!draft || !order) return { code: 404, error: '复购草稿或新采购单不存在。' }
  if (String(draft.companyId) !== String(order.companyId)) {
    // A buyer may submit the new inquiry through the anonymous path. Once the
    // buyer confirms the repeat draft, move only that unconfirmed prospect to
    // the existing verified company. Never merge an already-won order.
    if (order.dealStatus !== 'unconfirmed') return { code: 403, error: '采购单与复购客户不匹配。' }
    const contact = db.prepare('SELECT id FROM crmContacts WHERE companyId=? ORDER BY updated DESC LIMIT 1').get(draft.companyId) as Row | undefined
    if (!contact) return { code: 409, error: '复购联系人不存在，请先核对客户档案。' }
    const oldCompany = String(order.companyId)
    db.prepare('UPDATE crmOrders SET companyId=?,contactId=?,updated=? WHERE orderId=?').run(draft.companyId, contact.id, now(), input.orderId)
    if (Number(db.prepare('SELECT count(*) AS n FROM crmOrders WHERE companyId=?').get(oldCompany)?.n ?? 0) === 0) {
      db.prepare('DELETE FROM crmDrafts WHERE companyId=?').run(oldCompany)
      db.prepare('DELETE FROM crmTasks WHERE companyId=?').run(oldCompany)
      db.prepare('DELETE FROM crmAssets WHERE companyId=?').run(oldCompany)
      db.prepare('DELETE FROM crmContacts WHERE companyId=?').run(oldCompany)
      db.prepare('DELETE FROM crmCompanies WHERE id=?').run(oldCompany)
    }
  }
  db.prepare('UPDATE crmOrders SET repeatSourceId=?,updated=? WHERE orderId=?').run(draft.sourceOrderId, now(), input.orderId)
  db.prepare("UPDATE crmRepeatDrafts SET status='submitted',updated=? WHERE id=?").run(now(), input.draftId)
  event(db, 'repeat_inquiry_submitted', { companyId: draft.companyId, orderId: input.orderId, repeatDraftId: input.draftId, data: { sourceOrderId: draft.sourceOrderId } })
  return { code: 200, orderId: input.orderId, sourceOrderId: draft.sourceOrderId }
}

export function saveAssetAuthorization(db: DatabaseSync, input: { assetId: string; status: 'approved' | 'pending' | 'revoked'; expiresAt?: number | null }) {
  initCrm(db)
  const asset = db.prepare('SELECT * FROM crmAssets WHERE id=?').get(input.assetId) as Row | undefined
  if (!asset) return { code: 404, error: '品牌资产不存在。' }
  db.prepare('UPDATE crmAssets SET authorizationStatus=?,expiresAt=?,updated=? WHERE id=?').run(input.status, input.expiresAt ?? null, now(), input.assetId)
  event(db, 'asset_authorization_updated', { companyId: asset.companyId, orderId: asset.orderId, data: { assetId: input.assetId, status: input.status } })
  return { code: 200, id: input.assetId, status: input.status }
}

export function addBrandAsset(db: DatabaseSync, input: { companyId: string; orderId?: string; kind?: string; body: unknown; status?: 'approved' | 'pending' | 'revoked'; expiresAt?: number | null }) {
  initCrm(db)
  if (!db.prepare('SELECT 1 FROM crmCompanies WHERE id=?').get(input.companyId)) return { code: 404, error: '客户档案不存在。' }
  const kind = String(input.kind || 'logo')
  if (!['logo', 'packaging', 'brand-color'].includes(kind)) return { code: 422, error: '品牌资产类型无效。' }
  const id = randomUUID(), status = input.status || 'pending'
  db.prepare('INSERT INTO crmAssets(id,companyId,orderId,kind,body,authorizationStatus,expiresAt,created,updated) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, input.companyId, input.orderId ?? null, kind, JSON.stringify(input.body ?? {}), status, input.expiresAt ?? null, now(), now())
  event(db, 'asset_added', { companyId: input.companyId, orderId: input.orderId, data: { assetId: id, kind, status } })
  return { code: 201, id, status }
}

export function previewImport(db: DatabaseSync, orders: unknown) {
  initCrm(db)
  if (!Array.isArray(orders) || orders.length > 1000) return { code: 422, error: '历史订单批次格式无效。' }
  const rows = [...new Map(orders.map((item: any) => ({ orderId: String(item?.orderId || item?.id || ''), companyName: String(item?.companyName || ''), contactName: String(item?.contactName || '') })).filter((item) => item.orderId).map((item) => [item.orderId, item])).values()]
  const runId = randomUUID(), matches = rows.map((item) => ({ ...item, exists: !!db.prepare('SELECT 1 FROM orders WHERE id=?').get(item.orderId), linked: !!db.prepare('SELECT 1 FROM crmOrders WHERE orderId=?').get(item.orderId) }))
  db.prepare('INSERT INTO crmImportRuns(id,body,created,updated) VALUES(?,?,?,?)').run(runId, JSON.stringify(matches), now(), now())
  return { code: 200, runId, rows: matches, counts: { total: matches.length, importable: matches.filter((r) => r.exists && !r.linked).length, skipped: matches.filter((r) => r.linked).length } }
}

export function commitImport(db: DatabaseSync, runId: string) {
  initCrm(db)
  const run = db.prepare("SELECT * FROM crmImportRuns WHERE id=? AND status='preview'").get(runId) as Row | undefined
  if (!run) return { code: 404, error: '导入预览不存在或已提交。' }
  const rows = JSON.parse(String(run.body)) as any[], linked: string[] = []
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const row of rows) {
      if (!row.exists || row.linked) continue
      const result = linkOrder(db, row.orderId, row)
      if (!('error' in result)) {
        db.prepare('INSERT INTO crmImportLinks(runId,orderId,companyId,createdCompany,createdLink) VALUES(?,?,?,?,?)').run(runId, row.orderId, result.companyId, result.created ? 1 : 0, result.created ? 1 : 0)
        linked.push(row.orderId)
      }
    }
    db.prepare("UPDATE crmImportRuns SET status='committed',updated=? WHERE id=?").run(now(), runId)
    db.exec('COMMIT')
    return { code: 200, runId, linked: linked.length, orderIds: linked }
  } finally { if (db.isTransaction) db.exec('ROLLBACK') }
}

export function rollbackImport(db: DatabaseSync, runId: string) {
  initCrm(db)
  const run = db.prepare("SELECT * FROM crmImportRuns WHERE id=? AND status='committed'").get(runId) as Row | undefined
  if (!run) return { code: 404, error: '没有可回滚的导入。' }
  const links = db.prepare('SELECT * FROM crmImportLinks WHERE runId=?').all(runId) as Row[]
  db.exec('BEGIN IMMEDIATE')
  try {
    let removed = 0
    for (const link of links) {
      const count = Number(db.prepare('SELECT count(*) AS n FROM crmOrders WHERE companyId=?').get(link.companyId)?.n ?? 0)
      if (link.createdLink) { db.prepare('DELETE FROM crmOrders WHERE orderId=?').run(link.orderId); removed++ }
      if (link.createdCompany && count <= 1) {
        db.prepare('DELETE FROM crmDrafts WHERE companyId=?').run(link.companyId)
        db.prepare('DELETE FROM crmTasks WHERE companyId=?').run(link.companyId)
        db.prepare('DELETE FROM crmAssets WHERE companyId=?').run(link.companyId)
        db.prepare('DELETE FROM crmContacts WHERE companyId=?').run(link.companyId)
        db.prepare('DELETE FROM crmCompanies WHERE id=?').run(link.companyId)
      }
    }
    db.prepare("UPDATE crmImportRuns SET status='rolled_back',updated=? WHERE id=?").run(now(), runId)
    db.exec('COMMIT')
    return { code: 200, runId, removed }
  } finally { if (db.isTransaction) db.exec('ROLLBACK') }
}

export function dashboard(db: DatabaseSync, input: { from?: number; to?: number; demo?: boolean } = {}) {
  initCrm(db)
  const to = input.to ?? now(), from = input.from ?? to - 30 * 86400000, demo = input.demo ? 1 : 0
  const where = 'created BETWEEN ? AND ? AND demo=?'
  const eventCount = (name: string) => Number(db.prepare(`SELECT count(*) AS n FROM crmEvents WHERE event=? AND ${where}`).get(name, from, to, demo)?.n ?? 0)
  const due = Number(db.prepare("SELECT count(*) AS n FROM crmTasks WHERE dueAt BETWEEN ? AND ? AND status<>'ignored' AND demo=?").get(from, to, demo)?.n ?? 0)
  const done = Number(db.prepare("SELECT count(*) AS n FROM crmTasks WHERE dueAt BETWEEN ? AND ? AND status='done' AND demo=?").get(from, to, demo)?.n ?? 0)
  const views = Number(db.prepare("SELECT count(DISTINCT companyId) AS n FROM crmEvents WHERE event='repeat_plan_viewed' AND created BETWEEN ? AND ? AND demo=?").get(from, to, demo)?.n ?? 0)
  const repeats = Number(db.prepare("SELECT count(DISTINCT companyId) AS n FROM crmEvents WHERE event='repeat_inquiry_submitted' AND created BETWEEN ? AND ? AND demo=?").get(from, to, demo)?.n ?? 0)
  const firstWon = Number(db.prepare("SELECT count(DISTINCT c.companyId) AS n FROM crmOrders c LEFT JOIN serviceTotals s ON s.id=c.orderId WHERE c.dealStatus='won' AND c.dealAt BETWEEN ? AND ? AND c.demo=? AND c.repeatSourceId IS NULL AND coalesce(c.dealAmount,0)>coalesce(s.refunds,0)").get(from, to, demo)?.n ?? 0)
  const repeatWon = Number(db.prepare("SELECT count(DISTINCT c.companyId) AS n FROM crmOrders c LEFT JOIN serviceTotals s ON s.id=c.orderId WHERE c.dealStatus='won' AND c.dealAt BETWEEN ? AND ? AND c.demo=? AND c.repeatSourceId IS NOT NULL AND coalesce(c.dealAmount,0)>coalesce(s.refunds,0)").get(from, to, demo)?.n ?? 0)
  const repeatAmount = Number(db.prepare("SELECT coalesce(sum(CASE WHEN coalesce(c.dealAmount,0)>coalesce(s.refunds,0) THEN c.dealAmount-coalesce(s.refunds,0) ELSE 0 END),0) AS n FROM crmOrders c LEFT JOIN serviceTotals s ON s.id=c.orderId WHERE c.dealStatus='won' AND c.dealAt BETWEEN ? AND ? AND c.demo=? AND c.repeatSourceId IS NOT NULL").get(from, to, demo)?.n ?? 0)
  const delivered = Number(db.prepare(`SELECT count(DISTINCT contactId) AS n FROM crmEvents WHERE event='message_delivered' AND ${where}`).get(from, to, demo)?.n ?? 0)
  const unsubscribed = Number(db.prepare(`SELECT count(DISTINCT contactId) AS n FROM crmEvents WHERE event='unsubscribe' AND ${where}`).get(from, to, demo)?.n ?? 0)
  const funnelNames = ['product_view', 'product_explore', 'scenario_select', 'advisor_start', 'requirement_complete', 'design_start', 'design_save', 'plan_share', 'inquiry_submit', 'sample_request', 'order_confirm']
  const funnel = Object.fromEntries(funnelNames.map((name) => [name, Number(db.prepare(`SELECT count(DISTINCT json_extract(data,'$.sessionId')) AS n FROM crmEvents WHERE event=? AND ${where}`).get(name, from, to, demo)?.n ?? 0)]))
  const rate = (numerator: number, denominator: number) => denominator ? numerator / denominator : null
  return {
    from, to, demo: Boolean(demo), events: { inquirySubmitted: eventCount('inquiry_submitted'), taskCreated: eventCount('opportunity_created'), taskCompleted: eventCount('task_completed'), drafts: eventCount('message_draft_created'), repeatInquiries: eventCount('repeat_inquiry_submitted'), delivered, unsubscribed },
    followupCompletionRate: due ? done / due : null, repeatPlanInquiryRate: views ? repeats / views : null, repeatDealRate: firstWon ? repeatWon / firstWon : null, repeatDealAmount: repeatAmount,
    denominators: { due, views, firstWon },
    funnel,
    funnelRates: {
      viewToExplore: rate(funnel.product_explore, funnel.product_view),
      advisorToInquiry: rate(funnel.inquiry_submit, funnel.advisor_start),
      designToSave: rate(funnel.design_save, funnel.design_start),
      inquiryToSample: rate(funnel.sample_request, funnel.inquiry_submit),
      sampleToOrder: rate(funnel.order_confirm, funnel.sample_request),
    },
    unsubscribeRate: delivered ? unsubscribed / delivered : null,
  }
}

export function customers(db: DatabaseSync, query = '') {
  initCrm(db)
  const q = `%${query.trim()}%`
  return db.prepare(`SELECT c.*,count(DISTINCT o.orderId) AS orders,count(DISTINCT CASE WHEN o.dealStatus='won' THEN o.orderId END) AS deals,coalesce(sum(CASE WHEN o.dealStatus='won' THEN o.dealAmount ELSE 0 END),0) AS dealAmount,max(o.dealAt) AS lastDeal,(SELECT orderId FROM crmOrders pending WHERE pending.companyId=c.id AND pending.dealStatus='unconfirmed' ORDER BY pending.linkedAt DESC LIMIT 1) AS pendingOrderId,(SELECT orderId FROM crmOrders won WHERE won.companyId=c.id AND won.dealStatus='won' ORDER BY won.dealAt DESC LIMIT 1) AS lastWonOrderId FROM crmCompanies c LEFT JOIN crmOrders o ON o.companyId=c.id WHERE (?='' OR c.name LIKE ? OR c.city LIKE ?) GROUP BY c.id ORDER BY lastDeal DESC,c.updated DESC LIMIT 200`).all(query.trim(), q, q)
}

export type CustomerSegment = {
  companyId: string
  segment: string
  basis: string[]
  window: string
  updated: number
  manual: boolean
}

/** Recompute explainable segments from stored facts. No model-generated label is used. */
export function refreshSegments(db: DatabaseSync, at = now()) {
  initCrm(db)
  const rows = db.prepare('SELECT id FROM crmCompanies WHERE segmentManual=0').all() as Row[], results: CustomerSegment[] = []
  for (const company of rows) {
    const stats = db.prepare(`SELECT count(*) AS total,count(CASE WHEN dealStatus='won' THEN 1 END) AS won,
      coalesce(sum(CASE WHEN dealStatus='won' THEN dealAmount ELSE 0 END),0) AS amount,
      max(CASE WHEN dealStatus='won' THEN dealAt END) AS lastDeal,max(linkedAt) AS lastActivity
      FROM crmOrders WHERE companyId=? AND demo=0`).get(company.id) as Row
    const total = Number(stats.total), won = Number(stats.won), amount = Number(stats.amount), lastDeal = stats.lastDeal ? Number(stats.lastDeal) : 0
    const basis: string[] = []
    let segment = '待观察'
    if (total > 0 && won === 0) { segment = '高意向未成交'; basis.push('已有询价但没有厂家确认成交') }
    else if (won === 1) { segment = '首次成交'; basis.push('仅有 1 笔有效成交，优先售后回访') }
    else if (won >= 2) { segment = '高频复购'; basis.push(`已有 ${won} 笔有效成交`) }
    if (amount >= 1000000) { segment = '高价值'; basis.push(`有效成交额达到 ¥${(amount / 100).toLocaleString('zh-CN')}`) }
    if (lastDeal && at - lastDeal > 365 * 86400000) { segment = '沉睡'; basis.push('最近有效成交已超过 365 天') }
    if (!lastDeal && total === 0) basis.push('暂无有效采购历史')
    const window = '非演示有效订单，按企业累计历史计算'
    db.prepare('UPDATE crmCompanies SET segment=?,segmentBasis=?,segmentUpdated=?,updated=? WHERE id=?').run(segment, JSON.stringify(basis), at, at, company.id)
    results.push({ companyId: String(company.id), segment, basis, window, updated: at, manual: false })
  }
  return results
}

export function setSegmentOverride(db: DatabaseSync, input: { companyId: string; segment: string; basis?: string }) {
  initCrm(db)
  if (!db.prepare('SELECT 1 FROM crmCompanies WHERE id=?').get(input.companyId)) return { code: 404, error: '客户档案不存在。' }
  const segment = String(input.segment || '').trim().slice(0, 30)
  if (!segment) return { code: 422, error: '客户层级不能为空。' }
  db.prepare('UPDATE crmCompanies SET segment=?,segmentBasis=?,segmentUpdated=?,segmentManual=1,updated=? WHERE id=?').run(segment, JSON.stringify([String(input.basis || '厂家人工标记').slice(0, 120)]), now(), now(), input.companyId)
  return { code: 200, companyId: input.companyId, segment, manual: true }
}

export function segments(db: DatabaseSync, refresh = true) {
  initCrm(db)
  if (refresh) refreshSegments(db)
  return (db.prepare('SELECT id,name,city,segment,segmentBasis,segmentUpdated,segmentManual FROM crmCompanies ORDER BY CASE segment WHEN \'高意向未成交\' THEN 0 WHEN \'高价值\' THEN 1 WHEN \'首次成交\' THEN 2 WHEN \'高频复购\' THEN 3 WHEN \'沉睡\' THEN 4 ELSE 5 END,updated DESC LIMIT 200').all() as Row[]).map((row) => ({ ...row, basis: (() => { try { return JSON.parse(String(row.segmentBasis || '[]')) } catch { return [] } })(), updated: row.segmentUpdated ? Number(row.segmentUpdated) : null, manual: Boolean(row.segmentManual) }))
}

const calendarStages = [
  { days: 60, stage: '节前60天', suggestion: '识别历史采购客户，核对联系人与品牌资产。' },
  { days: 35, stage: '节前35天', suggestion: '邀请符合条件的客户试用新品，确认口味、地址和可用批次。' },
  { days: 21, stage: '节前21天', suggestion: '准备答谢礼盒或贺卡，核对营销授权、预算和库存。' },
  { days: 14, stage: '节前14天', suggestion: '生成称呼、署名和节日寄语卡稿，确认地址后再安排寄送。' },
  { days: 3, stage: '节前3天', suggestion: '核对签名、退订方式与频次，审核后按计划寄送或发送。' },
  { days: -7, stage: '节后7天', suggestion: '对已交付客户进行回访，记录满意度和后续意向。' },
] as const

export function generateMarketingCalendar(db: DatabaseSync, input: {
  holiday?: string; holidayDate: string; now?: number; region?: string; stockCycleDays?: number;
  budgetFen?: number; customerPreference?: string; owner?: string; deadline?: string
}) {
  initCrm(db)
  const holiday = holidayTimestamp(input.holidayDate)
  if (!holiday) return { code: 422, error: '节日日期无效。' }
  const at = input.now ?? now(), year = new Date(holiday).getFullYear(), scenario = String(input.holiday || '中秋礼盒').slice(0, 80)
  const region = String(input.region || '').trim().slice(0, 60), stockCycleDays = Math.max(0, Math.min(365, Math.floor(Number(input.stockCycleDays || 0)))), budgetFen = Math.max(0, Math.floor(Number(input.budgetFen || 0)))
  const customerPreference = String(input.customerPreference || '').trim().slice(0, 160), owner = String(input.owner || '').trim().slice(0, 80), deadline = String(input.deadline || '').trim().slice(0, 30)
  const rows = db.prepare(`SELECT orderId,companyId,contactId,demo FROM crmOrders
    WHERE dealStatus='won' AND demo=0 AND orderId IN (SELECT orderId FROM crmOrders WHERE dealStatus='won')`).all() as Row[]
  const created: string[] = []
  for (const row of rows) {
    for (const item of calendarStages) {
      const due = holiday - item.days * 86400000
      if (due < at) continue
      const uniqueKey = `${row.companyId}|${scenario}|${year}|${item.days}d|${region}|${stockCycleDays}|${customerPreference}`
      if (db.prepare('SELECT id FROM crmTasks WHERE uniqueKey=?').get(uniqueKey)) continue
      const id = randomUUID(), trigger = `已核实成交单 ${row.orderId}，${scenario}${item.days >= 0 ? '前 ' + item.days + ' 天' : '后 7 天'}`
      const suggestion = [item.suggestion, region && `区域：${region}`, stockCycleDays && `备货周期：${stockCycleDays} 天`, customerPreference && `客户偏好：${customerPreference}`, budgetFen && `预算上限：¥${(budgetFen / 100).toFixed(2)}`, deadline && `截止：${deadline}`].filter(Boolean).join(' · ')
      db.prepare('INSERT INTO crmTasks(id,companyId,contactId,orderId,scenario,year,stage,dueAt,status,trigger,suggestion,owner,demo,region,stockCycleDays,budgetFen,customerPreference,deadline,uniqueKey,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, row.companyId, row.contactId, row.orderId, scenario, year, item.stage, due, 'open', trigger, suggestion, owner, 0, region, stockCycleDays, budgetFen, customerPreference, deadline, uniqueKey, at, at)
      event(db, 'calendar_task_created', { companyId: row.companyId, contactId: row.contactId, orderId: row.orderId, taskId: id, data: { scenario, year, stage: item.stage, days: item.days, region, stockCycleDays, budgetFen, customerPreference, deadline } })
      created.push(id)
    }
  }
  return { code: 200, created: created.length, taskIds: created, year, scenario }
}

export function marketingCalendar(db: DatabaseSync, year?: number) {
  initCrm(db)
  const target = year && Number.isInteger(year) ? year : new Date().getFullYear()
  return db.prepare('SELECT t.*,c.name AS companyName,ct.name AS contactName FROM crmTasks t JOIN crmCompanies c ON c.id=t.companyId LEFT JOIN crmContacts ct ON ct.id=t.contactId WHERE t.year=? ORDER BY t.dueAt,t.companyId LIMIT 500').all(target).map((row: any) => ({ ...row, dueAt: Number(row.dueAt), overdue: row.status === 'open' && Number(row.dueAt) < now() }))
}

export function customerDetail(db: DatabaseSync, id: string) {
  initCrm(db)
  const company = db.prepare('SELECT * FROM crmCompanies WHERE id=?').get(id) as Row | undefined
  if (!company) return null
  const contacts = (db.prepare('SELECT id,name,title,address,marketingStatus,marketingUpdated FROM crmContacts WHERE companyId=?').all(id) as Row[]).map((contact) => ({
    ...contact,
    consents: db.prepare('SELECT channel,category,granted,source,changedAt FROM crmConsents WHERE contactId=? ORDER BY channel,category').all(contact.id),
  }))
  const orders = db.prepare('SELECT o.orderId,o.stage,o.dealStatus,o.dealAmount,o.dealAt,o.repeatSourceId,o.demo,o.linkedAt FROM crmOrders o WHERE o.companyId=? ORDER BY o.linkedAt DESC').all(id)
  const assets = db.prepare('SELECT id,orderId,kind,authorizationStatus,expiresAt,created,updated FROM crmAssets WHERE companyId=? ORDER BY updated DESC').all(id)
  const tasks = db.prepare('SELECT id,scenario,year,stage,dueAt,status,trigger,suggestion,owner,lastResult FROM crmTasks WHERE companyId=? ORDER BY dueAt DESC').all(id)
  const timeline = customerTimeline(db, id)
  return { company, contacts, orders, assets, tasks, timeline }
}

export function customerTimeline(db: DatabaseSync, companyId: string) {
  initCrm(db)
  const rows = db.prepare(`SELECT event,contactId,orderId,taskId,repeatDraftId,data,created FROM crmEvents
    WHERE companyId=? ORDER BY created DESC LIMIT 200`).all(companyId) as Row[]
  return rows.map((row) => {
    let data: any = {}
    try { data = JSON.parse(String(row.data || '{}')) } catch {}
    return { event: String(row.event), contactId: row.contactId, orderId: row.orderId, taskId: row.taskId, repeatDraftId: row.repeatDraftId, data, created: Number(row.created) }
  })
}

const promotionPlatforms = new Set(['微信公众号', '小红书', '抖音', '展会', '其他'])
const campaignStatuses = new Set(['draft', 'submitted', 'approved', 'paused', 'archived'])

function campaignLink(token: string) {
  return '/?src=' + encodeURIComponent(token)
}

export function listPromotionAssets(db: DatabaseSync, input: { platform?: string; q?: string; verificationStatus?: string } = {}) {
  initCrm(db)
  const q = `%${String(input.q || '').trim()}%`, platform = String(input.platform || '')
  return db.prepare(`SELECT * FROM crmPromotionAssets
    WHERE (?='' OR platform=?) AND (?='' OR verificationStatus=?)
      AND (?='' OR title LIKE ? OR audience LIKE ? OR entryPoint LIKE ? OR content LIKE ?)
    ORDER BY favorite DESC,updated DESC LIMIT 300`).all(platform, platform, String(input.verificationStatus || ''), String(input.verificationStatus || ''), String(input.q || '').trim(), q, q, q, q)
}

export function savePromotionAsset(db: DatabaseSync, input: {
  id?: string; title: string; platform: string; sourceType?: string; sourceUrl?: string; collectedAt?: string;
  audience?: string; entryPoint?: string; content?: string; verificationStatus?: 'pending' | 'verified' | 'rejected'
}) {
  initCrm(db)
  const title = String(input.title || '').trim().slice(0, 120), platform = String(input.platform || '').trim()
  if (!title || !promotionPlatforms.has(platform)) return { code: 422, error: '请填写资料标题和有效平台。' }
  const sourceUrl = String(input.sourceUrl || '').trim().slice(0, 500)
  if (sourceUrl && (!URL.canParse(sourceUrl) || !/^https:$/.test(new URL(sourceUrl).protocol))) return { code: 422, error: '来源链接必须是 HTTPS 地址。' }
  const dedupeKey = (sourceUrl || `${platform}|${title}|${String(input.entryPoint || '').trim()}`).toLowerCase()
  const t = now(), id = String(input.id || '').trim() || randomUUID()
  const existing = db.prepare('SELECT id FROM crmPromotionAssets WHERE dedupeKey=? AND id<>?').get(dedupeKey, id) as Row | undefined
  if (existing) return { code: 409, error: '资料已存在，已按来源去重。', id: String(existing.id) }
  const status = input.verificationStatus || 'pending'
  if (input.id && db.prepare('SELECT id FROM crmPromotionAssets WHERE id=?').get(id)) {
    db.prepare(`UPDATE crmPromotionAssets SET title=?,platform=?,sourceType=?,sourceUrl=?,collectedAt=?,audience=?,entryPoint=?,content=?,verificationStatus=?,updated=? WHERE id=?`)
      .run(title, platform, String(input.sourceType || '公开案例').slice(0, 60), sourceUrl, String(input.collectedAt || '').slice(0, 30), String(input.audience || '').slice(0, 160), String(input.entryPoint || '').slice(0, 160), String(input.content || '').slice(0, 2000), status, t, id)
  } else {
    db.prepare(`INSERT INTO crmPromotionAssets(id,title,platform,sourceType,sourceUrl,collectedAt,audience,entryPoint,content,verificationStatus,dedupeKey,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, title, platform, String(input.sourceType || '公开案例').slice(0, 60), sourceUrl, String(input.collectedAt || '').slice(0, 30), String(input.audience || '').slice(0, 160), String(input.entryPoint || '').slice(0, 160), String(input.content || '').slice(0, 2000), status, dedupeKey, t, t)
  }
  return { code: input.id ? 200 : 201, id, status }
}

export function togglePromotionAssetFavorite(db: DatabaseSync, input: { id: string; favorite: boolean }) {
  initCrm(db)
  const row = db.prepare('SELECT id FROM crmPromotionAssets WHERE id=?').get(input.id) as Row | undefined
  if (!row) return { code: 404, error: '推广资料不存在。' }
  db.prepare('UPDATE crmPromotionAssets SET favorite=?,updated=? WHERE id=?').run(input.favorite ? 1 : 0, now(), input.id)
  return { code: 200, id: input.id, favorite: Boolean(input.favorite) }
}

export function reviewPromotionAsset(db: DatabaseSync, input: { id: string; status: 'verified' | 'rejected'; reviewer?: string }) {
  initCrm(db)
  if (!['verified', 'rejected'].includes(input.status)) return { code: 422, error: '资料审核状态无效。' }
  const row = db.prepare('SELECT id FROM crmPromotionAssets WHERE id=?').get(input.id) as Row | undefined
  if (!row) return { code: 404, error: '推广资料不存在。' }
  db.prepare('UPDATE crmPromotionAssets SET verificationStatus=?,updated=? WHERE id=?').run(input.status, now(), input.id)
  return { code: 200, id: input.id, status: input.status, reviewer: String(input.reviewer || '厂家销售').slice(0, 80) }
}

export function createCampaign(db: DatabaseSync, input: {
  id?: string; name: string; channel: string; product?: string; audience?: string; budgetFen?: number;
  goal?: string; startAt?: string; endAt?: string; assetIds?: string[]
}) {
  initCrm(db)
  const name = String(input.name || '').trim().slice(0, 120), channel = String(input.channel || '').trim().slice(0, 40)
  if (!name || !channel) return { code: 422, error: '请填写活动名称和渠道。' }
  const id = String(input.id || '').trim() || randomUUID(), token = 'cmp_' + randomUUID().replaceAll('-', '').slice(0, 20), t = now()
  const budgetFen = Math.max(0, Math.floor(Number(input.budgetFen || 0)))
  if (input.id && db.prepare('SELECT id FROM crmCampaigns WHERE id=?').get(id)) {
    db.prepare(`UPDATE crmCampaigns SET name=?,channel=?,product=?,audience=?,budgetFen=?,goal=?,startAt=?,endAt=?,version=version+1,updated=? WHERE id=?`)
      .run(name, channel, String(input.product || '').slice(0, 120), String(input.audience || '').slice(0, 160), budgetFen, String(input.goal || '').slice(0, 300), String(input.startAt || '').slice(0, 30), String(input.endAt || '').slice(0, 30), t, id)
  } else {
    db.prepare(`INSERT INTO crmCampaigns(id,name,channel,product,audience,budgetFen,goal,startAt,endAt,status,version,sourceToken,created,updated) VALUES(?,?,?,?,?,?,?,?,?,'draft',1,?,?,?)`)
      .run(id, name, channel, String(input.product || '').slice(0, 120), String(input.audience || '').slice(0, 160), budgetFen, String(input.goal || '').slice(0, 300), String(input.startAt || '').slice(0, 30), String(input.endAt || '').slice(0, 30), token, t, t)
  }
  if (Array.isArray(input.assetIds)) {
    db.prepare('DELETE FROM crmCampaignAssets WHERE campaignId=?').run(id)
    const add = db.prepare('INSERT OR IGNORE INTO crmCampaignAssets(campaignId,assetId) VALUES(?,?)')
    for (const assetId of input.assetIds.slice(0, 100)) if (db.prepare('SELECT id FROM crmPromotionAssets WHERE id=?').get(String(assetId))) add.run(id, String(assetId))
  }
  const row = db.prepare('SELECT * FROM crmCampaigns WHERE id=?').get(id) as Row
  return { code: input.id ? 200 : 201, campaign: { ...row, link: campaignLink(String(row.sourceToken)) } }
}

export function listCampaigns(db: DatabaseSync) {
  initCrm(db)
  return db.prepare(`SELECT c.*,count(ca.assetId) AS assetCount FROM crmCampaigns c LEFT JOIN crmCampaignAssets ca ON ca.campaignId=c.id GROUP BY c.id ORDER BY c.updated DESC LIMIT 200`).all().map((row: any) => ({ ...row, link: campaignLink(String(row.sourceToken)) }))
}

export function updateCampaign(db: DatabaseSync, input: { id: string; action: 'submit' | 'approve' | 'pause' | 'resume' | 'archive'; reviewedBy?: string }) {
  initCrm(db)
  const row = db.prepare('SELECT * FROM crmCampaigns WHERE id=?').get(input.id) as Row | undefined
  if (!row) return { code: 404, error: '活动不存在。' }
  const next: Record<string, string> = { submit: 'submitted', approve: 'approved', pause: 'paused', resume: 'draft', archive: 'archived' }
  const status = next[input.action]
  if (!status || !campaignStatuses.has(status)) return { code: 422, error: '活动状态无效。' }
  if (input.action === 'approve' && row.status !== 'submitted') return { code: 409, error: '活动需先提交审核。' }
  if (input.action === 'approve') {
    const blocked = db.prepare(`SELECT count(*) AS n FROM crmCampaignAssets ca JOIN crmPromotionAssets a ON a.id=ca.assetId WHERE ca.campaignId=? AND a.verificationStatus<>'verified'`).get(input.id) as Row
    if (Number(blocked.n) > 0) return { code: 409, error: '活动仍包含未核实的推广资料。' }
  }
  if (input.action === 'submit' && !String(row.goal || '').trim()) return { code: 422, error: '提交审核前请填写活动目标。' }
  db.prepare('UPDATE crmCampaigns SET status=?,reviewedBy=coalesce(?,reviewedBy),reviewedAt=CASE WHEN ?=\'approved\' THEN ? ELSE reviewedAt END,updated=? WHERE id=?')
    .run(status, input.reviewedBy || null, status, now(), now(), input.id)
  return { code: 200, id: input.id, status }
}

export function promotionData(db: DatabaseSync, input: { platform?: string; q?: string } = {}) {
  return { assets: listPromotionAssets(db, input), campaigns: listCampaigns(db) }
}

const membershipRoles = new Set(['tea', 'enterprise'])
export function membershipRules(db: DatabaseSync) {
  initCrm(db)
  return (db.prepare('SELECT role,benefits,quota,validityDays,updated FROM crmMembershipRules ORDER BY role').all() as Row[]).map((row) => ({ ...row, benefits: (() => { try { return JSON.parse(String(row.benefits)) } catch { return [] } })() }))
}

export function saveMembershipRule(db: DatabaseSync, input: { role: 'tea' | 'enterprise'; benefits: string[]; quota: number; validityDays: number }) {
  initCrm(db)
  if (!membershipRoles.has(input.role)) return { code: 422, error: '会员角色无效。' }
  const benefits = input.benefits.filter((item) => String(item).trim()).slice(0, 10).map((item) => String(item).trim().slice(0, 80))
  const quota = Math.max(0, Math.min(100, Math.floor(Number(input.quota)))), validityDays = Math.max(1, Math.min(3650, Math.floor(Number(input.validityDays))))
  db.prepare('INSERT INTO crmMembershipRules(role,benefits,quota,validityDays,updated) VALUES(?,?,?,?,?) ON CONFLICT(role) DO UPDATE SET benefits=excluded.benefits,quota=excluded.quota,validityDays=excluded.validityDays,updated=excluded.updated')
    .run(input.role, JSON.stringify(benefits), quota, validityDays, now())
  return { code: 200, role: input.role, benefits, quota, validityDays }
}

function contactForUser(db: DatabaseSync, userId: string) {
  return db.prepare('SELECT ct.*,c.name AS companyName,c.verified AS companyVerified,c.id AS companyId FROM crmContacts ct JOIN crmCompanies c ON c.id=ct.companyId WHERE ct.userId=? ORDER BY ct.updated DESC LIMIT 1').get(userId) as Row | undefined
}

export function membershipForUser(db: DatabaseSync, userId: string) {
  initCrm(db)
  const contact = contactForUser(db, userId)
  if (!contact) return null
  const memberships = db.prepare('SELECT id,role,status,acceptedRules,benefits,quota,usedQuota,validFrom,validTo,verifiedBy,verifiedAt FROM crmMemberships WHERE contactId=? ORDER BY role').all(contact.id).map((row: any) => ({ ...row, acceptedRules: Boolean(row.acceptedRules), benefits: (() => { try { return JSON.parse(String(row.benefits)) } catch { return [] } })() }))
  return { contact: { id: contact.id, name: contact.name, address: contact.address, deliveryPreference: contact.deliveryPreference || '', companyName: contact.companyName, companyVerified: Boolean(contact.companyVerified) }, memberships, rules: membershipRules(db) }
}

export function joinMembership(db: DatabaseSync, input: { userId: string; role: 'tea' | 'enterprise'; acceptedRules: boolean }) {
  initCrm(db)
  if (!membershipRoles.has(input.role) || input.acceptedRules !== true) return { code: 422, error: '加入会员前需要确认会员规则。' }
  const contact = contactForUser(db, input.userId)
  if (!contact) return { code: 404, error: '请先提交一笔询价建立客户档案。' }
  const rule = db.prepare('SELECT * FROM crmMembershipRules WHERE role=?').get(input.role) as Row
  const active = input.role === 'tea' || Boolean(contact.companyVerified), status = active ? 'active' : 'pending', t = now()
  const validTo = active ? t + Number(rule.validityDays) * 86400000 : null
  const id = randomUUID()
  db.prepare(`INSERT INTO crmMemberships(id,companyId,contactId,role,status,acceptedRules,benefits,quota,usedQuota,validFrom,validTo,created,updated)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(contactId,role) DO UPDATE SET status=excluded.status,acceptedRules=1,benefits=excluded.benefits,quota=excluded.quota,validFrom=excluded.validFrom,validTo=excluded.validTo,updated=excluded.updated`)
    .run(id, contact.companyId, contact.id, input.role, status, 1, rule.benefits, rule.quota, 0, active ? t : null, validTo, t, t)
  event(db, 'membership_joined', { companyId: contact.companyId, contactId: contact.id, data: { role: input.role, status } })
  return { code: 201, role: input.role, status }
}

export function updateSelfService(db: DatabaseSync, input: { userId: string; address?: string; deliveryPreference?: string }) {
  initCrm(db)
  const contact = contactForUser(db, input.userId)
  if (!contact) return { code: 404, error: '客户档案不存在。' }
  const address = String(input.address || '').trim().slice(0, 160), deliveryPreference = String(input.deliveryPreference || '').trim().slice(0, 40)
  if (!address) return { code: 422, error: '请填写收货地址。' }
  db.prepare('UPDATE crmContacts SET address=?,deliveryPreference=?,updated=? WHERE id=?').run(address, deliveryPreference, now(), contact.id)
  event(db, 'customer_profile_updated', { companyId: contact.companyId, contactId: contact.id, data: { deliveryPreference } })
  return { code: 200, address, deliveryPreference }
}

export function exitMembership(db: DatabaseSync, input: { userId: string; role: 'tea' | 'enterprise' }) {
  initCrm(db)
  const contact = contactForUser(db, input.userId)
  if (!contact || !membershipRoles.has(input.role)) return { code: 404, error: '会员记录不存在。' }
  db.prepare("UPDATE crmMemberships SET status='exited',updated=? WHERE contactId=? AND role=?").run(now(), contact.id, input.role)
  event(db, 'membership_exited', { companyId: contact.companyId, contactId: contact.id, data: { role: input.role } })
  return { code: 200, role: input.role, status: 'exited' }
}

export function listMemberships(db: DatabaseSync) {
  initCrm(db)
  return db.prepare(`SELECT m.*,c.name AS companyName,ct.name AS contactName,ct.address,ct.deliveryPreference
    FROM crmMemberships m JOIN crmCompanies c ON c.id=m.companyId JOIN crmContacts ct ON ct.id=m.contactId
    ORDER BY m.updated DESC LIMIT 300`).all().map((row: any) => ({ ...row, acceptedRules: Boolean(row.acceptedRules), benefits: (() => { try { return JSON.parse(String(row.benefits)) } catch { return [] } })() }))
}

export function reviewMembership(db: DatabaseSync, input: { id: string; status: 'active' | 'declined'; reviewedBy: string }) {
  initCrm(db)
  const row = db.prepare('SELECT * FROM crmMemberships WHERE id=?').get(input.id) as Row | undefined
  if (!row || !['active', 'declined'].includes(input.status)) return { code: 404, error: '会员申请不存在。' }
  const t = now(), validTo = input.status === 'active' ? t + Number((db.prepare('SELECT validityDays FROM crmMembershipRules WHERE role=?').get(row.role) as Row)?.validityDays || 365) * 86400000 : null
  db.prepare('UPDATE crmMemberships SET status=?,verifiedBy=?,verifiedAt=?,validFrom=?,validTo=?,updated=? WHERE id=?').run(input.status, String(input.reviewedBy || '厂家销售').slice(0, 80), t, input.status === 'active' ? t : null, validTo, t, input.id)
  return { code: 200, id: input.id, status: input.status }
}

