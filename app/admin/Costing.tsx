'use client'
import { useState } from 'react'
import { money } from '../../lib/catalog'
import {
  marginText,
  materialName,
  unit,
  type CostReport,
  type CostSheet,
  type Extra,
  type MaterialMove,
} from '../../lib/costs'
import type { Work } from '../../lib/production'
import './costing.css'

export function PriceField({
  label,
  value,
  change,
  placeholder,
  required = false,
  max = 100000,
  disabled = false,
}: {
  label: string
  value: number | null | undefined
  change: (fen: number | null) => void
  placeholder?: string
  required?: boolean
  max?: number
  disabled?: boolean
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={0}
        step="0.01"
        max={max}
        inputMode="decimal"
        required={required}
        placeholder={placeholder ?? '待录入'}
        defaultValue={value == null ? '' : value / 100}
        disabled={disabled}
        onChange={(e) => change(e.target.value === '' ? null : Math.round(e.target.valueAsNumber * 100))}
      />
    </label>
  )
}
export function LossPanel({
  costs,
  work,
  history,
  locked,
  busy,
  save,
}: {
  costs: CostReport
  work: Work
  history: MaterialMove[]
  locked: boolean
  busy: boolean
  save: (action: Extra, key: string, n: number, note: string) => void
}) {
  const items = costs.lines
  const pending = items.find((l) => l.missing > 0)
  const [action, choose] = useState<Extra>(pending ? '补领' : '损耗')
  const [key, select] = useState(pending?.key ?? items[0].key)
  const [amount, set] = useState('')
  const [note, write] = useState('')
  const row = items.find((l) => l.key === key)!
  const canEdit = locked && work.issued > work.completed
  const size = unit(key)
  const recipe =
    size === '克' ? work.recipe.tea[key] : work.recipe.packs[key as keyof typeof work.recipe.packs]!
  const max = action === '损耗' ? row.net - row.lost - work.completed * recipe : row.missing
  const valid = Number.isInteger(+amount) && +amount > 0 && +amount <= max
  if (!canEdit && !history.length) return null
  return (
    <details className="factoryLoss" open={!!pending && canEdit}>
      <summary>损耗与补领 · {history.length} 笔</summary>
      {canEdit && (
        <>
          {pending && (
            <p className="costRisk">
              待补领{' '}
              {items
                .filter((l) => l.missing)
                .map((l) => materialName(l.key) + ' ' + l.missing + ' ' + unit(l.key))
                .join('、')}
            </p>
          )}
          <div className="batchTabs">
            {(['损耗', '补领'] as const).map((a) => (
              <button
                type="button"
                key={a}
                aria-pressed={action === a}
                disabled={busy || (a === '补领' && !pending)}
                onClick={() => {
                  choose(a)
                  set('')
                  if (a === '补领' && pending) select(pending.key)
                }}
              >
                {a}
              </button>
            ))}
          </div>
          <label>
            订单物料
            <select
              aria-label="订单物料"
              value={key}
              disabled={busy}
              onChange={(e) => {
                select(e.target.value)
                set('')
              }}
            >
              {items.map((l) => (
                <option key={l.key} value={l.key}>
                  {materialName(l.key)} · {unit(l.key)}
                </option>
              ))}
            </select>
          </label>
          <div className="batchQty">
            <input
              type="number"
              min={1}
              step={1}
              max={max}
              aria-label={action + '数量'}
              placeholder={action + '数量（' + size + '）'}
              value={amount}
              disabled={busy}
              onChange={(e) => set(e.target.value)}
            />
            <button type="button" disabled={!max || busy} onClick={() => set(String(max))}>
              最多 {max} {size}
            </button>
          </div>
          <p>{action === '损耗' ? '仅登记已领物料损耗，不重复扣库存。' : '按未补损耗从可用库存额外出库。'}</p>
          <input
            placeholder="损耗原因或补领说明（选填）"
            aria-label="物料说明"
            maxLength={200}
            value={note}
            disabled={busy}
            onChange={(e) => write(e.target.value)}
          />
          <button
            type="button"
            className="primary"
            disabled={busy || !valid}
            onClick={() => save(action, key, +amount, note)}
          >
            {action === '损耗' ? '登记损耗' : '确认补领'}
          </button>
        </>
      )}
      {!!history.length && (
        <div className="costLog">
          {history.map((m) => (
            <article key={m.revision}>
              <b>
                {m.action} · {materialName(m.material)} {m.quantity} {unit(m.material)}
              </b>
              <p>
                {new Date(m.created).toLocaleString('zh-CN', { hour12: false })} {m.note}
              </p>
            </article>
          ))}
        </div>
      )}
    </details>
  )
}

const value = (n: number | null) => (n == null ? '待录入' : money(n))
export default function Costing({
  costs,
  busy,
  quote,
  save,
}: {
  costs: CostReport
  busy: boolean
  quote: number
  save: (s: CostSheet) => void
}) {
  const { sheet, finished, lines, result: r } = costs
  const [draft, update] = useState(sheet)
  const edit = (group: 'standard' | 'actual', key: string, n: number | null) =>
    update((d) => ({ ...d, [group]: { ...d[group], [key]: n } }))
  const keys = Object.keys(sheet.standard)
  const delta = r.actual !== null && r.estimate !== null ? r.actual - r.estimate : null
  const price = (group: 'standard' | 'actual', key: string) => {
    const labor = key === 'process'
    const label = (group === 'standard' ? '预估' : '实际') + (labor ? '加工等费用' : materialName(key))
    const standard = draft.standard[key]
    return (
      <PriceField
        label={label}
        required={group === 'standard'}
        disabled={group === 'standard' && sheet.standard[key] != null}
        value={draft[group][key]}
        change={(n) => edit(group, key, n)}
        placeholder={group === 'actual' && standard != null ? '同预估 ' + money(standard) : undefined}
        max={labor ? 1e10 : 100000}
      />
    )
  }
  const liveMaterial = lines.some((l) => l.actual === null) ? null : lines.reduce((n, l) => n + l.actual!, 0)
  return (
    <section className="orderCosts">
      <h3>成本与毛利</h3>
      <div className="profitGrid">
        <span>
          预估成本<b>{value(r.estimate)}</b>
        </span>
        <span>
          {finished ? '实际成本' : '已耗材料成本'}
          <b>{value(finished ? r.actual : liveMaterial)}</b>
        </span>
        {finished && (
          <>
            <span>
              {r.quoted ? '按报价测算毛利' : '订单毛利'}
              <b className={(r.profit ?? 0) < 0 ? 'costRisk' : ''}>{value(r.profit)}</b>
            </span>
            <span>
              毛利率<b>{marginText(r.rate)}</b>
            </span>
          </>
        )}
      </div>
      {finished && delta !== null && (
        <p className={delta > 0 ? 'costRisk' : ''}>
          {delta === 0
            ? '实际成本与预估一致'
            : (delta > 0 ? '超出预估 ' : '低于预估 ') + money(Math.abs(delta))}
        </p>
      )}
      <p>
        {costs.service ? '扣除退款后收入' : r.quoted ? '订单报价' : '成交金额'} {money(r.revenue)} · 损耗成本{' '}
        {value(r.waste)}
      </p>
      {costs.service && (
        <div>
          <b>售后调整</b>
          <p>
            生产成本 {value(costs.service.base)} − 在库退品成本 {value(costs.service.credit)} ＋ 售后支出{' '}
            {money(costs.service.charges)}
          </p>
          <p>
            原收入 {money(r.revenue + costs.service.refunds)} · 售后抵减 {money(costs.service.refunds)}
          </p>
          <p>合格退品按整单平均生产成本入库，领用后计回成本。成交金额请填退款前金额。</p>
        </div>
      )}
      {r.estimate === null && <p className="costRisk">缺少成本基准，请补录本单价格。</p>}
      {finished && r.estimate !== null && keys.some((k) => sheet.actual[k] == null) && (
        <p>未填写实际价的项目沿用预估单价。</p>
      )}
      {finished && r.quoted && <p>毛利按报价测算，填入成交金额后计入实际毛利统计。</p>}
      <details>
        <summary>成本明细与损耗</summary>
        {lines.map((l) => (
          <article key={l.key}>
            <b>
              {materialName(l.key)} · {unit(l.key)}
            </b>
            <p>
              计划 {l.planned} · 净出库 {l.net} · 损耗 {l.lost} · 补领 {l.extra}
            </p>
            <p>
              预估 {value(l.estimate)} · 实际 {value(l.actual)} · 损耗 {value(l.waste)}
            </p>
          </article>
        ))}
        <p>
          加工等费用 · 预估 {value(costs.estimateProcess)} · {finished ? '实际' : '暂计'}{' '}
          {value(costs.actualProcess)}
        </p>
        <p>材料按净出库量计价，已含损耗。毛利按扣除退款后的收入减去调整后实际成本计算。</p>
      </details>
      <details>
        <summary>录入成本与成交金额</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save(draft)
          }}
        >
          <p>确认时保存预估单价，缺项可补录一次。实际单价留空沿用预估值。</p>
          {keys.map((k) => (
            <div key={k}>
              <b>
                {k === 'process'
                  ? '整单人工、制版及其他生产费用（元）'
                  : materialName(k) + (unit(k) === '克' ? '（元/千克）' : '（元/件）')}
              </b>
              <div className="costPair">
                {price('standard', k)}
                {price('actual', k)}
              </div>
            </div>
          ))}
          <PriceField
            label="成交金额（元）"
            value={draft.revenue}
            max={1e10}
            change={(n) => update((d) => ({ ...d, revenue: n }))}
            placeholder={'留空按报价 ' + money(quote)}
          />
          <button type="submit" className="primary" disabled={busy}>
            保存订单成本
          </button>
        </form>
      </details>
    </section>
  )
}
