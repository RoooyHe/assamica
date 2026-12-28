'use client'

import { useEffect, useState } from 'react'
import { CalendarClock, Check, MessageSquareText, RefreshCw, UsersRound, Tags, CalendarDays, Crown, Gift, Megaphone } from 'lucide-react'
import { sitePath } from '../../lib/sitePath'
import Promotion from './Promotion'

type Task = { id: string; companyName: string; contactName?: string; scenario: string; stage: string; dueAt: number; status: string; overdue: boolean; trigger: string; suggestion: string; owner: string; lastResult: string; region?: string; stockCycleDays?: number; budgetFen?: number; customerPreference?: string; deadline?: string }
type Customer = { id: string; name: string; city: string; orders: number; deals: number; dealAmount: number; lastDeal?: number; pendingOrderId?: string; lastWonOrderId?: string }
type Segment = { id: string; name: string; city: string; segment: string; basis: string[]; updated?: number | null; manual: boolean }
type DraftPreview = { id: string; body: string; status: string; target?: string | null; contactId?: string | null; evidence?: { facts?: { approvedAssetIds?: string[] } } }
type Offer = { id: string; name: string; discountPercent: number; minFen: number; validFrom: number; validTo: number; maxUses: number; usedCount: number; status: string; approvedBy?: string }
type Membership = { id: string; companyName: string; contactName: string; role: string; status: string; benefits: string[]; quota: number; usedQuota: number; acceptedRules: boolean; address: string; deliveryPreference: string }

const date = (value: number) => new Date(value).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
const money = (value: number) => '¥' + (value / 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 })

export default function Crm({ token }: { token: string }) {
  const [view, setView] = useState<'tasks' | 'customers' | 'members' | 'segments' | 'calendar' | 'offers' | 'promotion' | 'metrics' | 'channel-queue'>('tasks')
  const [tasks, setTasks] = useState<Task[]>([]), [customerRows, setCustomers] = useState<Customer[]>([])
  const [segmentRows, setSegments] = useState<Segment[]>([]), [calendarRows, setCalendar] = useState<Task[]>([]), [membershipRows, setMemberships] = useState<Membership[]>([])
  const [offerRows, setOffers] = useState<Offer[]>([]), [channelRows, setChannelRows] = useState<any[]>([]), [channelMonitoring, setChannelMonitoring] = useState<any>(null)
  const [metrics, setMetrics] = useState<any>(null), [error, setError] = useState(''), [message, setMessage] = useState('')
  const [draftPreview, setDraftPreview] = useState<DraftPreview | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [calendarConfig, setCalendarConfig] = useState({ holiday: '中秋礼盒', holidayDate: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10), region: '', stockCycleDays: '', budgetFen: '', customerPreference: '', owner: '', deadline: '' })
  const auth: Record<string, string> = token ? { Authorization: 'Bearer ' + token } : {}
  async function get(path: string) {
    const res = await fetch(sitePath('/api/admin/crm' + path), { cache: 'no-store', headers: auth })
    const data = await res.json()
    if (!res.ok) throw Error(data.error || 'CRM 读取失败。')
    return data
  }
  async function load(next = view) {
    setBusy(true); setError('')
    try {
      if (next === 'tasks') setTasks((await get('?view=tasks')).tasks || [])
      else if (next === 'customers') setCustomers((await get('?view=customers')).customers || [])
      else if (next === 'members') setMemberships((await get('?view=members')).memberships || [])
      else if (next === 'segments') setSegments((await get('?view=segments')).segments || [])
      else if (next === 'calendar') setCalendar((await get('?view=calendar')).tasks || [])
      else if (next === 'offers') setOffers((await get('?view=offers')).offers || [])
      else if (next === 'channel-queue') { const data = await get('?view=channel-queue'); setChannelRows(data.queue || []); setChannelMonitoring(data.monitoring || null) }
      else setMetrics(await get('?view=dashboard'))
    } catch (e) { setError(e instanceof Error ? e.message : 'CRM 读取失败。') } finally { setBusy(false) }
  }
  useEffect(() => { void load() }, [view])
  async function post(action: string, body: Record<string, unknown> = {}) {
    setBusy(true); setError(''); setMessage('')
    try {
      const res = await fetch(sitePath('/api/admin/crm'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify({ action, ...body }) })
      const data = await res.json()
      if (!res.ok) throw Error(data.error || 'CRM 操作失败。')
      if (action === 'draft-message' && data?.id) setDraftPreview(data)
      setMessage(action === 'generate-tasks' || action === 'generate-calendar' ? `已生成 ${data.created ?? 0} 条任务。` : '已保存。')
      await load()
      return data
    } catch (e) { setError(e instanceof Error ? e.message : 'CRM 操作失败。') } finally { setBusy(false) }
  }
  async function openCustomer(id: string) {
    try { setDetail((await get('?view=customer&id=' + encodeURIComponent(id))).customer || null) }
    catch (e) { setError(e instanceof Error ? e.message : '客户档案读取失败。') }
  }
  async function prepareDemo() {
    const holidayDate = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)
    const seeded = await post('seed-demo', { holidayDate })
    if (seeded?.code === 200 || seeded?.orderId) await post('generate-tasks', { holiday: '中秋礼盒', holidayDate, leadDays: 60, demo: true })
  }
  function memberTier(row: Customer) {
    if (row.deals >= 3 || row.dealAmount >= 1000000) return { label: '钻石会员', color: 'diamond', next: '节日新品试用 + 专属复购方案' }
    if (row.deals >= 2 || row.dealAmount >= 500000) return { label: '金卡会员', color: 'gold', next: '节前贺卡礼盒试用' }
    if (row.deals >= 1) return { label: '银卡会员', color: 'silver', next: '完成首单回访并征得营销授权' }
    return { label: '潜在会员', color: 'lead', next: '邀请试饮，补齐企业与联系人档案' }
  }
  const memberRows = customerRows.map((row) => ({ ...row, tier: memberTier(row) }))
  const holidayDate = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10)
  return <section className="crmPanel">
    <div className="crmToolbar">
      <div className="crmViewTabs">
        <button className={view === 'tasks' ? 'active' : ''} onClick={() => setView('tasks')}><CalendarClock />今日跟进</button>
        <button className={view === 'customers' ? 'active' : ''} onClick={() => setView('customers')}><UsersRound />企业客户</button>
        <button className={view === 'members' ? 'active' : ''} onClick={() => setView('members')}><Crown />私域会员</button>
        <button className={view === 'segments' ? 'active' : ''} onClick={() => setView('segments')}><Tags />客户分层</button>
        <button className={view === 'calendar' ? 'active' : ''} onClick={() => setView('calendar')}><CalendarDays />营销日历</button>
        <button className={view === 'offers' ? 'active' : ''} onClick={() => setView('offers')}>优惠规则</button>
        <button className={view === 'promotion' ? 'active' : ''} onClick={() => setView('promotion')}><Megaphone />推广方案</button>
        <button className={view === 'channel-queue' ? 'active' : ''} onClick={() => setView('channel-queue')}>渠道队列</button>
        <button className={view === 'metrics' ? 'active' : ''} onClick={() => setView('metrics')}><RefreshCw />复购数据</button>
      </div>
      <button disabled={busy} onClick={() => load()}><RefreshCw />刷新</button>
    </div>
    <div className="crmActions">
      <button disabled={busy} onClick={() => post('generate-tasks', { holiday: '中秋礼盒', holidayDate: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10), leadDays: 60 })}>生成节前提醒</button>
      <button disabled={busy} onClick={() => post('generate-calendar', { ...calendarConfig, stockCycleDays: Number(calendarConfig.stockCycleDays || 0), budgetFen: Number(calendarConfig.budgetFen || 0) })}>生成营销日历</button>
      <button disabled={busy} onClick={() => post('generate-tasks', { holiday: '节日贺卡礼盒新品试用', holidayDate, leadDays: 45, scenario: '会员新品试用' })}><Gift />生成会员试用任务</button>
      <button disabled={busy} onClick={() => void prepareDemo()}>准备复购演示</button>
      <button disabled={busy} onClick={() => post('create-offer', { name: '中秋企业茶礼', discountPercent: 95, minFen: 0, validFrom: Date.now(), validTo: Date.now() + 60 * 86400000, maxUses: 100 })}>新建 95 折规则</button>
      <button disabled={busy} onClick={() => post('process-channel-queue', { limit: 20 })}>执行已审核渠道队列</button>
      <button disabled={busy} onClick={() => post('retry-channel-alerts', { limit: 20 })}>重试失败告警</button>
      <small>CRM-P0/P1 只生成内部任务与预览草稿，未经审核不会向客户外发。</small>
    </div>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {draftPreview && <section className="crmDraftPreview"><div><h3>跟进话术预览</h3><small>{draftPreview.target || '联系人待核实'} · {draftPreview.status === 'draft' ? '待审核' : draftPreview.status}</small></div><textarea value={draftPreview.body} maxLength={2000} rows={5} onChange={(e) => setDraftPreview({ ...draftPreview, body: e.target.value })} /><p className="sub">依据已写入草稿。已获准品牌资产 {draftPreview.evidence?.facts?.approvedAssetIds?.length ?? 0} 项，发送前仍需审核和渠道授权。</p><div className="btns"><button disabled={busy} onClick={() => post('update-draft', { id: draftPreview.id, action: 'edit', body: draftPreview.body })}>保存修改</button><button disabled={busy || draftPreview.status !== 'draft'} onClick={() => post('update-draft', { id: draftPreview.id, action: 'review', reviewedBy: '厂家销售' })}>标记已审核</button><button disabled={busy || !draftPreview.contactId} onClick={() => post('set-consent', { contactId: draftPreview.contactId, channel: 'email', category: 'marketing', granted: true, source: '厂家审核' })}>允许邮件营销</button><button disabled={busy || !draftPreview.contactId} onClick={() => post('record-message-result', { draftId: draftPreview.id, result: 'delivered', simulated: true })}>模拟送达</button><button disabled={busy || !draftPreview.contactId} onClick={() => post('record-message-result', { draftId: draftPreview.id, result: 'unsubscribed', simulated: true, reason: '联系人退订' })}>模拟退订</button><button disabled={busy} onClick={() => { void post('update-draft', { id: draftPreview.id, action: 'revoke' }); setDraftPreview(null) }}>撤销</button></div></section>}
    {view === 'tasks' && <div className="crmList">
      {!tasks.length && <p className="sub">暂无跟进任务。确认成交后，可按节日日期生成去重提醒。</p>}
      {tasks.map((task) => <article className={'crmTask ' + (task.overdue ? 'overdue' : '')} key={task.id}>
        <div><strong>{task.companyName}</strong><span>{task.contactName || '联系人待核实'} · {task.scenario} · {task.stage}</span></div>
        <p>{task.trigger}</p><small>{task.suggestion}</small>
        <div className="crmTaskFoot"><span>{task.overdue ? '已逾期 · ' : '截止 '} {date(task.dueAt)}{task.owner ? ' · ' + task.owner : ''}</span>
          <button disabled={busy || task.status !== 'open'} onClick={() => post('draft-message', { taskId: task.id, kind: 'repurchase' })}><MessageSquareText />起草话术</button>
          <button disabled={busy || task.status !== 'open'} onClick={() => post('update-task', { id: task.id, action: 'defer', dueAt: Date.now() + 86400000, result: '已延期一天' })}>延期</button>
          <button disabled={busy || task.status !== 'open'} onClick={() => post('update-task', { id: task.id, action: 'ignore', result: '暂不跟进' })}>忽略</button>
          <button disabled={busy || task.status !== 'open'} onClick={() => post('update-task', { id: task.id, action: 'complete', result: '已完成内部跟进' })}><Check />完成</button>
        </div>
      </article>)}
    </div>}
    {view === 'customers' && <div className="crmTable"><table><thead><tr><th>企业</th><th>城市</th><th>订单</th><th>成交</th><th>累计成交额</th><th>上次成交</th><th>操作</th></tr></thead><tbody>{customerRows.map((row) => <tr key={row.id}><td><button className="crmLink" onClick={() => void openCustomer(row.id)}><strong>{row.name}</strong></button></td><td>{row.city || '待核实'}</td><td>{row.orders}</td><td>{row.deals}</td><td>{money(row.dealAmount)}</td><td>{row.lastDeal ? date(row.lastDeal) : '—'}</td><td>{row.pendingOrderId && <button disabled={busy} onClick={() => post('confirm-deal', { orderId: row.pendingOrderId, confirmed: true })}>确认成交</button>}{row.lastWonOrderId && <button disabled={busy} onClick={async () => { const data = await post('repeat-draft', { sourceOrderId: row.lastWonOrderId, mode: 'refresh' }); if (data?.config) { sessionStorage.setItem('assamica:repeat-draft', JSON.stringify({ config: data.config, mode: data.mode })); window.open(sitePath('/#studio'), '_blank', 'noopener'); } }}>复购方案</button>}</td></tr>)}</tbody></table>{!customerRows.length && <p className="sub">暂无已建立的客户档案。</p>}</div>}
    {view === 'members' && <section className="crmMembers"><div className="crmMemberIntro"><div><h3>正式会员状态</h3><p>询价客户不会自动成为会员。茶友会员需主动确认规则，企业会员还需核验企业和联系人权限。权益、名额和有效期来自会员规则表。</p></div><div className="crmMemberRules"><span><b>茶友会员</b>收藏礼盒 · 新品试饮</span><span><b>企业会员</b>节前打样 · 贺卡礼盒</span></div></div><div className="crmTable"><table><thead><tr><th>企业 / 联系人</th><th>角色</th><th>状态</th><th>权益</th><th>名额</th><th>收货地址</th><th>操作</th></tr></thead><tbody>{membershipRows.map((row) => <tr key={row.id}><td><b>{row.companyName}</b><small>{row.contactName}</small></td><td>{row.role === 'enterprise' ? '企业会员' : '茶友会员'}</td><td>{row.status === 'active' ? '已生效' : row.status === 'pending' ? '待核验' : row.status === 'declined' ? '已拒绝' : '已退出'}</td><td>{row.benefits.join(' · ') || '待配置'}</td><td>{row.usedQuota}/{row.quota}</td><td>{row.address || '待补充'}{row.deliveryPreference ? ' · ' + row.deliveryPreference : ''}</td><td>{row.status === 'pending' && <><button disabled={busy} onClick={() => post('review-membership', { id: row.id, status: 'active', reviewedBy: '厂家销售' })}>通过</button><button disabled={busy} onClick={() => post('review-membership', { id: row.id, status: 'declined', reviewedBy: '厂家销售' })}>拒绝</button></>}</td></tr>)}</tbody></table>{!membershipRows.length && <p className="sub">暂无会员申请。客户在自助页面确认规则后会出现在这里。</p>}</div></section>}
    {view === 'segments' && <div className="crmTable"><table><thead><tr><th>企业</th><th>客户层级</th><th>依据</th><th>更新时间</th><th>来源</th></tr></thead><tbody>{segmentRows.map((row) => <tr key={row.id}><td><strong>{row.name}</strong><small>{row.city || '城市待核实'}</small></td><td><b>{row.segment || '待观察'}</b></td><td>{row.basis.join(' · ') || '暂无依据'}</td><td>{row.updated ? date(row.updated) : '—'}</td><td>{row.manual ? '人工标记' : '系统事实'}</td></tr>)}</tbody></table>{!segmentRows.length && <p className="sub">暂无客户分层数据。</p>}</div>}
    {view === 'calendar' && <><section className="crmDraftPreview"><h3>节日运营参数</h3><p className="sub">按区域、备货周期、客户偏好和预算生成可复核的内部任务。任务仍需销售审核后才能外发。</p><div className="fields"><label>节日<input value={calendarConfig.holiday} onChange={(e) => setCalendarConfig({ ...calendarConfig, holiday: e.target.value })} /></label><label>日期<input type="date" value={calendarConfig.holidayDate} onChange={(e) => setCalendarConfig({ ...calendarConfig, holidayDate: e.target.value })} /></label><label>区域<input placeholder="例如昆明" value={calendarConfig.region} onChange={(e) => setCalendarConfig({ ...calendarConfig, region: e.target.value })} /></label><label>备货周期（天）<input type="number" min="0" value={calendarConfig.stockCycleDays} onChange={(e) => setCalendarConfig({ ...calendarConfig, stockCycleDays: e.target.value })} /></label><label>预算上限（分）<input type="number" min="0" value={calendarConfig.budgetFen} onChange={(e) => setCalendarConfig({ ...calendarConfig, budgetFen: e.target.value })} /></label><label>责任人<input value={calendarConfig.owner} onChange={(e) => setCalendarConfig({ ...calendarConfig, owner: e.target.value })} /></label><label>客户偏好<input value={calendarConfig.customerPreference} onChange={(e) => setCalendarConfig({ ...calendarConfig, customerPreference: e.target.value })} /></label><label>执行截止<input type="date" value={calendarConfig.deadline} onChange={(e) => setCalendarConfig({ ...calendarConfig, deadline: e.target.value })} /></label></div></section><div className="crmList">{!calendarRows.length && <p className="sub">暂无营销日历任务。确认成交后生成节日日期和倒排周期。</p>}{calendarRows.map((task) => <article className={'crmTask ' + (task.overdue ? 'overdue' : '')} key={task.id}><div><strong>{task.companyName}</strong><span>{task.scenario} · {task.stage}{task.region ? ' · ' + task.region : ''}</span></div><p>{task.suggestion}</p><div className="crmTaskFoot"><span>{task.overdue ? '已逾期 · ' : '计划 '} {date(task.dueAt)}{task.owner ? ' · ' + task.owner : ''}</span><button disabled={busy || task.status !== 'open'} onClick={() => post('update-task', { id: task.id, action: 'complete', result: '已完成日历阶段' })}><Check />完成阶段</button></div></article>)}</div></>}
    {view === 'offers' && <div className="crmTable"><table><thead><tr><th>规则</th><th>适用折扣</th><th>门槛</th><th>有效期</th><th>次数</th><th>状态</th><th>操作</th></tr></thead><tbody>{offerRows.map((offer) => <tr key={offer.id}><td><strong>{offer.name}</strong></td><td>{offer.discountPercent} 折</td><td>{money(offer.minFen)}</td><td>{date(offer.validFrom)} – {date(offer.validTo)}</td><td>{offer.usedCount}/{offer.maxUses}</td><td>{offer.status === 'approved' ? '已审核' : '待审核'}</td><td>{offer.status !== 'approved' && <button disabled={busy} onClick={() => post('approve-offer', { id: offer.id, approvedBy: '厂家销售' })}>审核通过</button>}</td></tr>)}</tbody></table>{!offerRows.length && <p className="sub">暂无优惠规则。新建规则后需审核才会生效。</p>}</div>}
    {view === 'channel-queue' && <>
      <section className="crmDraftPreview"><h3>渠道供应商配置</h3><p className="sub">真实发送仅在 CRM_LIVE_MESSAGING=1 且对应供应商配置完整时启用。密钥只从服务端环境读取，不在页面展示。</p><div className="crmMetrics">{(channelMonitoring?.channels || []).map((channel: any) => <div key={channel.channel}><b>{channel.label} · {channel.transport}</b><strong>{channel.configured ? '已配置' : '未配置'}</strong><small>{channel.requirement}</small><button disabled={busy} onClick={() => post('test-channel-provider', { channel: channel.channel })}>联调探活</button></div>)}</div><h4>实时通知供应商</h4><div className="crmMetrics">{(channelMonitoring?.notificationConfiguration?.providers || []).map((provider: any) => <div key={provider.provider}><b>{provider.label}</b><strong>{provider.configured ? '已配置' : '未配置'}</strong><small>{provider.requirement}</small><button disabled={busy} onClick={() => post('test-notification-provider', { provider: provider.provider })}>发送测试通知</button></div>)}</div><p className="sub">失败告警 webhook {channelMonitoring?.alertConfiguration?.configured ? '已配置' : '未配置'} · 实时通知 {channelMonitoring?.notificationConfiguration?.configured ? '已配置' : '未配置'}。微信、短信和物流使用供应商 HTTP JSON 接口。邮件使用 SMTP。供应商发送成功后应调用渠道回执接口更新送达状态。</p></section>
      <section className="crmMetrics">{(channelMonitoring?.channels || []).map((channel: any) => <div key={channel.channel}><b>{channel.label} 队列</b><strong>{channel.total}</strong><small>待执行 {channel.queued} · 重试 {channel.retry} · 失败 {channel.failed} · 已送达 {channel.delivered}</small></div>)}</section>
      <div className="crmTable"><h3>最近失败与重试</h3><table><thead><tr><th>渠道</th><th>联系人</th><th>状态</th><th>尝试次数</th><th>最近错误</th><th>更新时间</th><th>操作</th></tr></thead><tbody>{(channelMonitoring?.recentFailures || []).map((row: any) => <tr key={row.id}><td>{row.channel}</td><td>{row.contactName || '待核实'}</td><td>{row.status}</td><td>{row.attempts}</td><td>{row.lastError || '—'}</td><td>{date(Number(row.updated))}</td><td><button disabled={busy} onClick={() => post('retry-channel', { queueId: row.id })}>手动重试</button></td></tr>)}</tbody></table>{!(channelMonitoring?.recentFailures || []).length && <p className="sub">暂无失败或重试记录。</p>}</div>
      <div className="crmTable"><h3>实时通知投递</h3><table><thead><tr><th>事件</th><th>渠道</th><th>状态</th><th>错误</th><th>更新时间</th></tr></thead><tbody>{(channelMonitoring?.notifications || []).map((row: any) => <tr key={row.id}><td>{row.event}</td><td>{row.channel}</td><td>{row.status}</td><td>{row.lastError || '—'}</td><td>{date(Number(row.updated))}</td></tr>)}</tbody></table>{!(channelMonitoring?.notifications || []).length && <p className="sub">暂无实时通知记录。</p>}</div>
      <div className="crmTable"><h3>审核后执行队列</h3><table><thead><tr><th>渠道</th><th>联系人</th><th>状态</th><th>尝试次数</th><th>最近错误</th><th>更新时间</th><th>操作</th></tr></thead><tbody>{channelRows.map((row) => <tr key={row.id}><td>{row.channel}</td><td>{row.contactName || '待核实'}</td><td>{row.status}</td><td>{row.attempts}</td><td>{row.lastError || '—'}</td><td>{date(Number(row.updated))}</td><td>{['failed', 'retry'].includes(row.status) && <button disabled={busy} onClick={() => post('retry-channel', { queueId: row.id })}>手动重试</button>}</td></tr>)}</tbody></table>{!channelRows.length && <p className="sub">暂无审核后渠道任务。</p>}</div>
    </>}
    {view === 'promotion' && <Promotion token={token} />}
    {view === 'metrics' && metrics && <>
      <div className="crmMetrics"><div><b>跟进完成率</b><strong>{metrics.followupCompletionRate == null ? '暂无数据' : Math.round(metrics.followupCompletionRate * 100) + '%'}</strong><small>到期 {metrics.denominators?.due ?? 0} 条任务</small></div><div><b>方案再询价率</b><strong>{metrics.repeatPlanInquiryRate == null ? '暂无数据' : Math.round(metrics.repeatPlanInquiryRate * 100) + '%'}</strong><small>查看企业 {metrics.denominators?.views ?? 0}</small></div><div><b>复购成交率</b><strong>{metrics.repeatDealRate == null ? '暂无数据' : Math.round(metrics.repeatDealRate * 100) + '%'}</strong><small>完整观察首单 {metrics.denominators?.firstWon ?? 0}</small></div><div><b>复购成交额</b><strong>{money(metrics.repeatDealAmount || 0)}</strong><small>已排除演示数据</small></div><div><b>退订率</b><strong>{metrics.unsubscribeRate == null ? '暂无数据' : Math.round(metrics.unsubscribeRate * 100) + '%'}</strong><small>已送达 {metrics.events?.delivered ?? 0} 位联系人</small></div></div>
      <section className="crmFunnel"><h3>获客与询价漏斗</h3><p className="sub">按匿名会话去重，演示数据与正式数据隔离。</p><div className="crmFunnelGrid">{[['product_view', '产品浏览'], ['product_explore', '深入探索'], ['scenario_select', '选择场景'], ['advisor_start', '开始咨询'], ['requirement_complete', '需求整理'], ['design_start', '开始定制'], ['design_save', '保存方案'], ['plan_share', '分享方案'], ['inquiry_submit', '提交询价'], ['sample_request', '请求打样'], ['order_confirm', '确认成交']].map(([key, label]) => <div key={key}><b>{label}</b><strong>{metrics.funnel?.[key] ?? 0}</strong></div>)}</div><small>浏览→探索 {metrics.funnelRates?.viewToExplore == null ? '暂无数据' : Math.round(metrics.funnelRates.viewToExplore * 100) + '%'} · 咨询→询价 {metrics.funnelRates?.advisorToInquiry == null ? '暂无数据' : Math.round(metrics.funnelRates.advisorToInquiry * 100) + '%'}</small></section>
    </>}
    {detail && <div className="crmDetailBackdrop" role="presentation" onClick={() => setDetail(null)}><section className="crmDetail" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}><button className="crmDetailClose" onClick={() => setDetail(null)}>关闭</button><h3>{detail.company?.name || '客户档案'}</h3><p className="sub">{detail.company?.city || '城市待核实'} · 客户层级 {detail.company?.segment || '待观察'}</p><h4>联系人</h4>{detail.contacts?.map((item: any) => <div className="crmContact" key={item.id}><p>{item.name} · {item.title || '职务待核实'} · {item.marketingStatus || '消息偏好待确认'}</p><small>{item.consents?.length ? item.consents.map((consent: any) => `${consent.channel}/${consent.category} ${consent.granted ? '已授权' : '已拒绝'}`).join(' · ') : '尚无消息授权记录'}</small><div className="btns"><button onClick={() => post('set-consent', { contactId: item.id, channel: 'email', category: 'marketing', granted: true, source: '客户档案' })}>授权邮件营销</button><button onClick={() => post('set-consent', { contactId: item.id, channel: 'email', category: 'marketing', granted: false, source: '客户档案' })}>撤回邮件授权</button></div></div>)}<h4>客户时间线</h4>{detail.timeline?.length ? detail.timeline.map((item: any, index: number) => <p key={index}><b>{item.event}</b> · {new Date(item.created).toLocaleString('zh-CN')}{item.orderId ? ' · ' + item.orderId : ''}</p>) : <p className="sub">暂无时间线记录。</p>}<h4>采购历史</h4>{detail.orders?.map((item: any) => <p key={item.orderId}>{item.orderId} · {item.dealStatus} · {item.dealAmount == null ? '金额待确认' : money(item.dealAmount)}{item.repeatSourceId ? ' · 关联复购' : ''}</p>)}<h4>品牌资产</h4>{detail.assets?.length ? detail.assets.map((item: any) => <p key={item.id}>{item.kind} · {item.authorizationStatus}{item.expiresAt ? ' · 有效期 ' + date(item.expiresAt) : ''}</p>) : <p className="sub">暂无品牌资产记录。</p>}</section></div>}
  </section>
}

