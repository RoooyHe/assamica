import type { Detail } from '../../lib/followup'
import { checks, tasks, supplyStates, planIssue, type Plan } from '../../lib/tracking'

export default function InquiryPlan({ order, value, change, busy }: {
  order: Detail
  value: Plan
  change: (plan: Plan) => void
  busy: boolean
}) {
  const issue = planIssue(order, value, order.locked ? order.plan : undefined)
  const items = tasks(order)
  function edit(patch: Partial<Plan>) {
    change({ ...value, ...patch })
  }
  return (
    <fieldset disabled={busy} className="inquiryPlan">
      <legend>业务跟进</legend>
      <p>期望到货 {order.arrival || '待商定'} · {order.sampleKind ||
        (order.sample === 0 ? '无需打样' : order.sample ? '需打样' : '打样待沟通')} · 样稿{order.approval || '未送审'}</p>
      <div className="fields">
        <label>负责人<input value={value.owner} maxLength={40} placeholder="跟单人"
          onChange={(e) => edit({ owner: e.target.value })} /></label>
        <label>下次跟进日<input type="date" value={value.nextDate}
          onChange={(e) => edit({ nextDate: e.target.value })} /></label>
      </div>
      <label>下一步事项<input value={value.action} maxLength={160} placeholder="例如联系采购商确认包装样"
        onChange={(e) => edit({ action: e.target.value })} /></label>
      <strong>已核实 {value.done.length} / {items.length}</strong>
      <div className="checklist">
        {items.map((key) => (
          <label key={key}>
            <input type="checkbox" checked={value.done.includes(key)}
              onChange={(e) => edit({ done: e.target.checked ? [...value.done, key] : value.done.filter((k) => k !== key) })} />
            {checks[key]}
          </label>
        ))}
      </div>
      <p>以下信息对采购商可见，供货核实不会自动锁定库存。</p>
      <div className="fields">
        {order.sample !== 0 && <label>约定看样日<input type="date" disabled={order.locked}
          value={value.reviewDate} onChange={(e) => edit({ reviewDate: e.target.value })} /></label>}
        <label>供货确认状态<select value={value.supply} onChange={(e) => {
          const supply = e.target.value as Plan['supply']
          edit({ supply, promised: supply === '可供货' ? value.promised : '' })
        }}>
          {supplyStates.map((s) => <option key={s}>{s}</option>)}
        </select></label>
      </div>
      {value.supply === '可供货' && order.inquiryMode !== '开发新茶款' &&
        <label>厂家承诺到货日（未承诺请留空）<input type="date" value={value.promised}
          onChange={(e) => edit({ promised: e.target.value })} /></label>}
      {issue && <p role="alert">{issue}</p>}
    </fieldset>
  )
}
