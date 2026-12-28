import nodemailer from 'nodemailer'
import type { DatabaseSync } from 'node:sqlite'
import { createHmac, randomUUID } from 'node:crypto'
import { initCrm } from './crm.ts'

export type Channel = 'wechat' | 'sms' | 'email' | 'logistics'
export type NotificationProvider = 'feishu' | 'dingtalk' | 'wecom' | 'webhook'

const channelMeta: Record<Channel, { label: string; transport: string; requirement: string }> = {
  wechat: { label: '微信', transport: 'HTTP JSON', requirement: 'ASSAMICA_WECHAT_URL + ASSAMICA_WECHAT_KEY' },
  sms: { label: '短信', transport: 'HTTP JSON', requirement: 'ASSAMICA_SMS_URL + ASSAMICA_SMS_KEY' },
  email: { label: '邮件', transport: 'SMTP', requirement: 'SMTP_HOST + MAIL_FROM' },
  logistics: { label: '物流', transport: 'HTTP JSON', requirement: 'ASSAMICA_LOGISTICS_OUTBOUND_URL + ASSAMICA_LOGISTICS_OUTBOUND_KEY' },
}

function channelUrl(channel: Channel) {
  return process.env[channel === 'logistics' ? 'ASSAMICA_LOGISTICS_OUTBOUND_URL' : `ASSAMICA_${channel.toUpperCase()}_URL`] || ''
}

function channelKey(channel: Channel) {
  return process.env[channel === 'logistics' ? 'ASSAMICA_LOGISTICS_OUTBOUND_KEY' : `ASSAMICA_${channel.toUpperCase()}_KEY`] || ''
}

export function channelConfiguration() {
  return (['wechat', 'sms', 'email', 'logistics'] as Channel[]).map((channel) => ({
    channel,
    label: channelMeta[channel].label,
    transport: channelMeta[channel].transport,
    requirement: channelMeta[channel].requirement,
    enabled: process.env.CRM_LIVE_MESSAGING === '1',
    configured: process.env.CRM_LIVE_MESSAGING === '1' && (channel === 'email'
      ? Boolean(process.env.SMTP_HOST && process.env.MAIL_FROM)
      : Boolean(channelUrl(channel) && channelKey(channel))),
  }))
}

export function channelAlertConfiguration() {
  return { configured: Boolean(process.env.ASSAMICA_CHANNEL_ALERT_URL && process.env.ASSAMICA_CHANNEL_ALERT_KEY), endpoint: Boolean(process.env.ASSAMICA_CHANNEL_ALERT_URL) }
}

export function channelNotificationConfiguration() {
  const providers = notificationProviderConfiguration()
  return { configured: providers.some((provider) => provider.configured), endpoint: providers.some((provider) => provider.endpoint), source: providers.find((provider) => provider.configured)?.provider || 'none', providers }
}

export function notificationProviderConfiguration() {
  const direct = Boolean(process.env.ASSAMICA_CHANNEL_NOTIFY_URL && process.env.ASSAMICA_CHANNEL_NOTIFY_KEY)
  const fallback = Boolean(process.env.ASSAMICA_CHANNEL_ALERT_URL && process.env.ASSAMICA_CHANNEL_ALERT_KEY)
  return [
    { provider: 'feishu' as const, label: '飞书', requirement: 'ASSAMICA_FEISHU_WEBHOOK_URL', endpoint: Boolean(process.env.ASSAMICA_FEISHU_WEBHOOK_URL), configured: Boolean(process.env.ASSAMICA_FEISHU_WEBHOOK_URL) },
    { provider: 'dingtalk' as const, label: '钉钉', requirement: 'ASSAMICA_DINGTALK_WEBHOOK_URL，可选 ASSAMICA_DINGTALK_SECRET', endpoint: Boolean(process.env.ASSAMICA_DINGTALK_WEBHOOK_URL), configured: Boolean(process.env.ASSAMICA_DINGTALK_WEBHOOK_URL) },
    { provider: 'wecom' as const, label: '企业微信', requirement: 'ASSAMICA_WECOM_WEBHOOK_URL', endpoint: Boolean(process.env.ASSAMICA_WECOM_WEBHOOK_URL), configured: Boolean(process.env.ASSAMICA_WECOM_WEBHOOK_URL) },
    { provider: 'webhook' as const, label: '通用 webhook', requirement: 'ASSAMICA_CHANNEL_NOTIFY_URL + ASSAMICA_CHANNEL_NOTIFY_KEY', endpoint: Boolean(process.env.ASSAMICA_CHANNEL_NOTIFY_URL || process.env.ASSAMICA_CHANNEL_ALERT_URL), configured: direct || fallback },
  ]
}

export function channelMonitoring(db: DatabaseSync) {
  initCrm(db)
  const rows = db.prepare(`SELECT channel,
    count(*) AS total,
    sum(CASE WHEN status='queued' THEN 1 ELSE 0 END) AS queued,
    sum(CASE WHEN status='sending' THEN 1 ELSE 0 END) AS sending,
    sum(CASE WHEN status='retry' THEN 1 ELSE 0 END) AS retry,
    sum(CASE WHEN status='sent' THEN 1 ELSE 0 END) AS sent,
    sum(CASE WHEN status='delivered' THEN 1 ELSE 0 END) AS delivered,
    sum(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,
    sum(CASE WHEN status='unsubscribed' THEN 1 ELSE 0 END) AS unsubscribed,
    sum(attempts) AS attempts, max(updated) AS lastUpdated
    FROM crmChannelOutbox GROUP BY channel`).all() as any[]
  const byChannel = new Map(rows.map((row) => [String(row.channel), row]))
  const channels = channelConfiguration().map((config) => {
    const row = byChannel.get(config.channel) || {}
    return { ...config, total: Number(row.total || 0), queued: Number(row.queued || 0), sending: Number(row.sending || 0), retry: Number(row.retry || 0), sent: Number(row.sent || 0), delivered: Number(row.delivered || 0), failed: Number(row.failed || 0), unsubscribed: Number(row.unsubscribed || 0), attempts: Number(row.attempts || 0), lastUpdated: row.lastUpdated ? Number(row.lastUpdated) : null }
  })
  const recentFailures = db.prepare(`SELECT q.id,q.channel,q.status,q.attempts,q.lastError,q.updated,d.companyId,c.name AS contactName
    FROM crmChannelOutbox q JOIN crmDrafts d ON d.id=q.draftId LEFT JOIN crmContacts c ON c.id=d.contactId
    WHERE q.status IN ('retry','failed') ORDER BY q.updated DESC LIMIT 20`).all()
  const alerts = db.prepare(`SELECT a.*,q.channel FROM crmChannelAlerts a JOIN crmChannelOutbox q ON q.id=a.queueId ORDER BY a.updated DESC LIMIT 20`).all()
  const notifications = db.prepare('SELECT * FROM crmChannelNotifications ORDER BY updated DESC LIMIT 30').all()
  return { enabled: process.env.CRM_LIVE_MESSAGING === '1', channels, recentFailures, alertConfiguration: channelAlertConfiguration(), notificationConfiguration: channelNotificationConfiguration(), alerts, notifications }
}

export function listChannelQueue(db: DatabaseSync, status = '') {
  initCrm(db)
  return db.prepare(`SELECT q.*,d.kind,d.body,d.companyId,d.contactId,c.name AS contactName,c.email,c.phone,c.wechatId,c.address
    FROM crmChannelOutbox q JOIN crmDrafts d ON d.id=q.draftId LEFT JOIN crmContacts c ON c.id=d.contactId
    WHERE (?='' OR q.status=?) ORDER BY q.updated DESC LIMIT 200`).all(status, status)
}

function recordEvent(db: DatabaseSync, event: string, draft: any, data: Record<string, unknown>) {
  db.prepare('INSERT INTO crmEvents(event,companyId,contactId,taskId,demo,data,created) VALUES(?,?,?,?,?,?,?)')
    .run(event, draft.companyId ?? null, draft.contactId ?? null, draft.taskId ?? null, draft.demo ? 1 : 0, JSON.stringify(data), Date.now())
}

async function dispatchEmail(row: any) {
  const recipient = String(row.email || '').trim()
  if (!recipient || !recipient.includes('@')) throw new Error('联系人缺少有效邮箱')
  const port = Number(process.env.SMTP_PORT || 465)
  const smtp = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, requireTLS: true,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined })
  const info = await smtp.sendMail({ from: process.env.MAIL_FROM, to: recipient, subject: '添茶 · 客户跟进', text: String(row.body) })
  return String(info.messageId || '')
}

async function dispatchHttp(row: any) {
  const channel = String(row.channel) as Channel
  const url = channelUrl(channel), key = channelKey(channel)
  if (!url || !key) throw new Error('渠道适配器未配置')
  const target = channel === 'sms' ? row.phone : channel === 'wechat' ? row.wechatId : row.address
  if (!String(target || '').trim()) throw new Error('联系人缺少渠道目标地址')
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ channel, target, body: String(row.body), draftId: String(row.draftId), queueId: String(row.id) }),
    signal: AbortSignal.timeout(10000) })
  const text = await response.text()
  if (!response.ok) throw new Error(`渠道返回 ${response.status}: ${text.slice(0, 180)}`)
  try { return String((JSON.parse(text) as any).messageId || (JSON.parse(text) as any).id || '') } catch { return '' }
}

export async function testChannelProvider(channel: Channel) {
  const config = channelConfiguration().find((item) => item.channel === channel)
  if (!config) return { code: 422, error: '渠道类型无效。' }
  if (!config.configured) return { code: 409, error: `${config.label}供应商尚未配置完整。`, reason: 'provider_not_configured' }
  try {
    if (channel === 'email') {
      const port = Number(process.env.SMTP_PORT || 465)
      const smtp = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, requireTLS: true,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined })
      await smtp.verify()
    } else {
      const response = await fetch(channelUrl(channel), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${channelKey(channel)}` },
        body: JSON.stringify({ mode: 'healthcheck', test: true, channel }), signal: AbortSignal.timeout(10000) })
      if (!response.ok) throw new Error(`供应商返回 ${response.status}: ${(await response.text()).slice(0, 180)}`)
    }
    return { code: 200, channel, status: 'ok', testedAt: Date.now() }
  } catch (error) {
    return { code: 502, channel, status: 'failed', error: String(error instanceof Error ? error.message : error).slice(0, 240) }
  }
}

function notificationText(payload: Record<string, unknown>) {
  return Object.entries(payload).map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`).join('\n')
}

function notificationEndpoint(provider: NotificationProvider) {
  if (provider === 'feishu') return { url: process.env.ASSAMICA_FEISHU_WEBHOOK_URL || '', key: '', body: (payload: Record<string, unknown>) => ({ msg_type: 'text', content: { text: notificationText(payload) } }) }
  if (provider === 'dingtalk') return { url: process.env.ASSAMICA_DINGTALK_WEBHOOK_URL || '', key: process.env.ASSAMICA_DINGTALK_SECRET || '', body: (payload: Record<string, unknown>) => ({ msgtype: 'text', text: { content: notificationText(payload) }, at: { isAtAll: false } }) }
  if (provider === 'wecom') return { url: process.env.ASSAMICA_WECOM_WEBHOOK_URL || '', key: '', body: (payload: Record<string, unknown>) => ({ msgtype: 'text', text: { content: notificationText(payload) } }) }
  const direct = Boolean(process.env.ASSAMICA_CHANNEL_NOTIFY_URL && process.env.ASSAMICA_CHANNEL_NOTIFY_KEY)
  return { url: (direct ? process.env.ASSAMICA_CHANNEL_NOTIFY_URL : process.env.ASSAMICA_CHANNEL_ALERT_URL) || '', key: (direct ? process.env.ASSAMICA_CHANNEL_NOTIFY_KEY : process.env.ASSAMICA_CHANNEL_ALERT_KEY) || '', body: (payload: Record<string, unknown>) => payload }
}

async function deliverNotification(provider: NotificationProvider, payload: Record<string, unknown>) {
  const endpoint = notificationEndpoint(provider)
  if (!endpoint.url || (provider === 'webhook' && !endpoint.key)) throw new Error('通知供应商未配置')
  let url = endpoint.url
  if (provider === 'dingtalk' && endpoint.key) {
    const timestamp = Date.now().toString(), sign = createHmac('sha256', endpoint.key).update(`${timestamp}\n${endpoint.key}`).digest('base64')
    const parsed = new URL(url)
    parsed.searchParams.set('timestamp', timestamp); parsed.searchParams.set('sign', sign); url = parsed.toString()
  }
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(provider === 'webhook' ? { authorization: `Bearer ${endpoint.key}` } : {}) }, body: JSON.stringify(endpoint.body(payload)), signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error(`${provider} 通知返回 ${response.status}`)
}

export async function sendChannelNotification(db: DatabaseSync, input: { event: 'provider_test' | 'channel_failure'; channel: Channel | 'system'; queueId?: string; data: Record<string, unknown>; provider?: NotificationProvider }) {
  initCrm(db)
  const t = Date.now(), payload = { event: input.event, channel: input.channel, queueId: input.queueId || null, ...input.data, occurredAt: t }
  const providers = notificationProviderConfiguration().filter((item) => !input.provider || item.provider === input.provider)
  if (!providers.some((item) => item.configured)) {
    const id = randomUUID()
    db.prepare('INSERT INTO crmChannelNotifications(id,event,queueId,channel,provider,status,body,created,updated) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id, input.event, input.queueId || null, input.channel, input.provider || 'webhook', 'blocked', JSON.stringify(payload), t, t)
    return { status: 'blocked', id }
  }
  const results: Array<{ provider: NotificationProvider; status: string; id: string; error?: string }> = []
  for (const provider of providers.filter((item) => item.configured)) {
    const id = randomUUID()
    db.prepare('INSERT INTO crmChannelNotifications(id,event,queueId,channel,provider,status,body,created,updated) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id, input.event, input.queueId || null, input.channel, provider.provider, 'pending', JSON.stringify(payload), t, t)
    try {
      await deliverNotification(provider.provider, payload)
      db.prepare("UPDATE crmChannelNotifications SET status='sent',attempts=attempts+1,lastError='',updated=? WHERE id=?").run(Date.now(), id)
      results.push({ provider: provider.provider, status: 'sent', id })
    } catch (error) {
      const message = String(error instanceof Error ? error.message : error).slice(0, 240)
      db.prepare("UPDATE crmChannelNotifications SET status='failed',attempts=attempts+1,lastError=?,updated=? WHERE id=?").run(message, Date.now(), id)
      results.push({ provider: provider.provider, status: 'failed', id, error: message })
    }
  }
  const sent = results.find((result) => result.status === 'sent')
  const failed = results.find((result) => result.status === 'failed')
  return { status: sent ? 'sent' : failed ? 'failed' : 'blocked', results, ...(failed?.error ? { error: failed.error } : {}) }
}

export async function testNotificationProvider(db: DatabaseSync, provider: NotificationProvider) {
  const config = notificationProviderConfiguration().find((item) => item.provider === provider)
  if (!config) return { code: 422, error: '通知供应商类型无效。' }
  if (!config.configured) return { code: 409, error: `${config.label}通知供应商尚未配置。`, reason: 'notification_not_configured' }
  const result = await sendChannelNotification(db, { event: 'provider_test', channel: 'system', provider, data: { status: 'ok', test: true } })
  return { code: result.status === 'sent' ? 200 : 502, provider, status: result.status, error: 'error' in result ? result.error : undefined }
}

export async function sendChannelFailureAlert(db: DatabaseSync, queueId: string) {
  initCrm(db)
  const row = db.prepare(`SELECT q.id,q.channel,q.attempts,q.lastError,q.updated,draft.companyId,draft.contactId
    FROM crmChannelOutbox q JOIN crmDrafts draft ON draft.id=q.draftId WHERE q.id=?`).get(queueId) as any
  if (!row) return { status: 'missing' }
  const t = Date.now(), alertId = randomUUID()
  db.prepare(`INSERT INTO crmChannelAlerts(id,queueId,status,body,attempts,lastError,created,updated)
    VALUES(?,?, 'pending', ?,0,'',?,?) ON CONFLICT(queueId) DO NOTHING`)
    .run(alertId, queueId, JSON.stringify({ queueId, channel: row.channel, attempts: Number(row.attempts), error: String(row.lastError || ''), companyId: row.companyId, contactId: row.contactId }), t, t)
  const alert = db.prepare('SELECT * FROM crmChannelAlerts WHERE queueId=?').get(queueId) as any
  if (alert.status === 'sent') return { status: 'sent', idempotent: true }
  const notification = await sendChannelNotification(db, { event: 'channel_failure', channel: String(row.channel) as Channel, queueId, data: { attempts: Number(row.attempts), error: String(row.lastError || ''), companyId: row.companyId, contactId: row.contactId } })
  const notificationError = 'error' in notification ? notification.error : notification.status === 'blocked' ? '实时通知渠道未配置' : ''
  db.prepare('UPDATE crmChannelAlerts SET status=?,attempts=attempts+1,lastError=?,updated=? WHERE id=?')
    .run(notification.status, notificationError || '', t, alert.id)
  return { status: notification.status, error: notificationError }
}

export async function retryChannelAlerts(db: DatabaseSync, limit = 20) {
  initCrm(db)
  const rows = db.prepare("SELECT queueId FROM crmChannelAlerts WHERE status IN ('failed','blocked') AND attempts<5 ORDER BY updated LIMIT ?").all(Math.max(1, Math.min(100, limit))) as any[]
  const results = []
  for (const row of rows) results.push({ queueId: row.queueId, ...(await sendChannelFailureAlert(db, String(row.queueId))) })
  return { processed: results.length, results }
}

export function retryChannelJob(db: DatabaseSync, queueId: string) {
  initCrm(db)
  const row = db.prepare('SELECT q.*,d.companyId,d.contactId,d.taskId FROM crmChannelOutbox q JOIN crmDrafts d ON d.id=q.draftId WHERE q.id=?').get(queueId) as any
  if (!row) return { code: 404, error: '渠道任务不存在。' }
  if (!['failed', 'retry'].includes(String(row.status))) return { code: 409, error: '只有失败或待重试任务可以手动重试。' }
  const t = Date.now()
  db.prepare("UPDATE crmChannelOutbox SET status='queued',attempts=0,nextAttemptAt=?,lastError='',updated=? WHERE id=?").run(t, t, queueId)
  db.prepare("UPDATE crmDrafts SET status='queued',updated=? WHERE id=? AND status='failed'").run(t, row.draftId)
  recordEvent(db, 'message_retry_requested', row, { queueId, channel: row.channel, manual: true })
  return { code: 202, queueId, status: 'queued' }
}

export async function processChannelQueue(db: DatabaseSync, limit = 20) {
  initCrm(db)
  const rows = db.prepare(`SELECT q.*,d.kind,d.body,d.companyId,d.contactId,d.taskId,d.demo,c.email,c.phone,c.wechatId,c.address
    FROM crmChannelOutbox q JOIN crmDrafts d ON d.id=q.draftId LEFT JOIN crmContacts c ON c.id=d.contactId
    WHERE q.status IN ('queued','retry') AND q.nextAttemptAt<=? ORDER BY q.nextAttemptAt,q.created LIMIT ?`).all(Date.now(), Math.max(1, Math.min(100, limit))) as any[]
  const results: any[] = []
  for (const row of rows) {
    const claimed = db.prepare("UPDATE crmChannelOutbox SET status='sending',attempts=attempts+1,updated=? WHERE id=? AND status IN ('queued','retry')").run(Date.now(), row.id)
    if (!claimed.changes) continue
    const attempts = Number(row.attempts || 0) + 1
    try {
      const providerMessageId = row.channel === 'email' ? await dispatchEmail(row) : await dispatchHttp(row)
      db.prepare("UPDATE crmChannelOutbox SET status='sent',providerMessageId=?,lastError='',updated=? WHERE id=?").run(providerMessageId, Date.now(), row.id)
      db.prepare("UPDATE crmDrafts SET status='sent',updated=? WHERE id=? AND status='queued'").run(Date.now(), row.draftId)
      recordEvent(db, 'message_sent', row, { draftId: row.draftId, queueId: row.id, channel: row.channel, providerMessageId })
      results.push({ id: row.id, status: 'sent' })
    } catch (error) {
      const message = String(error instanceof Error ? error.message : error).slice(0, 240)
      const retry = attempts < 3
      db.prepare('UPDATE crmChannelOutbox SET status=?,lastError=?,nextAttemptAt=?,updated=? WHERE id=?')
        .run(retry ? 'retry' : 'failed', message, Date.now() + (retry ? [60000, 300000][attempts - 1] : 0), Date.now(), row.id)
      if (!retry) db.prepare("UPDATE crmDrafts SET status='failed',updated=? WHERE id=? AND status='queued'").run(Date.now(), row.draftId)
      recordEvent(db, 'message_failed', row, { draftId: row.draftId, queueId: row.id, channel: row.channel, reason: message, attempts })
      if (!retry) await sendChannelFailureAlert(db, String(row.id))
      results.push({ id: row.id, status: retry ? 'retry' : 'failed', error: message })
    }
  }
  return { processed: results.length, results }
}

export function channelReceipt(db: DatabaseSync, input: { queueId: string; result: 'delivered' | 'failed' | 'unsubscribed'; providerMessageId?: string; reason?: string }) {
  initCrm(db)
  const row = db.prepare('SELECT q.*,d.companyId,d.contactId,d.taskId FROM crmChannelOutbox q JOIN crmDrafts d ON d.id=q.draftId WHERE q.id=?').get(input.queueId) as any
  if (!row) return { code: 404, error: '渠道任务不存在。' }
  const status = input.result === 'delivered' ? 'delivered' : input.result === 'failed' ? 'failed' : 'unsubscribed'
  if (row.providerMessageId && input.providerMessageId && String(row.providerMessageId) !== String(input.providerMessageId)) return { code: 409, error: '渠道回执的供应商消息编号不一致。', reason: 'provider_message_mismatch' }
  if (['delivered', 'failed', 'unsubscribed'].includes(String(row.status)) && String(row.status) !== status) return { code: 409, error: '渠道回执状态已结束，拒绝状态回退。', reason: 'receipt_state_conflict' }
  if (String(row.status) === status) return { code: 200, queueId: input.queueId, status, idempotent: true }
  db.prepare('UPDATE crmChannelOutbox SET status=?,providerMessageId=coalesce(?,providerMessageId),lastError=?,updated=? WHERE id=?').run(status, input.providerMessageId || null, String(input.reason || '').slice(0, 240), Date.now(), input.queueId)
  db.prepare('UPDATE crmDrafts SET status=?,updated=? WHERE id=?').run(status, Date.now(), row.draftId)
  recordEvent(db, input.result === 'delivered' ? 'message_delivered' : input.result === 'failed' ? 'message_failed' : 'unsubscribe', row, { draftId: row.draftId, queueId: row.id, channel: row.channel, providerMessageId: input.providerMessageId || '', reason: input.reason || '' })
  if (input.result === 'unsubscribed' && row.contactId) db.prepare("UPDATE crmContacts SET marketingStatus='unsubscribed',marketingUpdated=?,updated=? WHERE id=?").run(Date.now(), Date.now(), row.contactId)
  return { code: 200, queueId: input.queueId, status }
}

