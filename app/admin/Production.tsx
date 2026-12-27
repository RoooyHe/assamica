'use client'
import { useState } from 'react'
import { actions, limit, portion, type Work, type Action } from '../../lib/production'
import { stockLabels, type Stock } from '../../lib/supply'
import { onFloor, type Usage } from '../../lib/costs'

function describe(stock: Stock) {
  return [
    ...Object.entries(stock.tea).map(([id, n]) => id + ' ' + n + ' g'),
    ...(Object.keys(stock.packs) as (keyof typeof stockLabels)[]).map(
      (k) => stockLabels[k] + ' × ' + stock.packs[k],
    ),
  ].join(' · ')
}
export default function Production({
  work,
  lines,
  total,
  locked,
  busy,
  save,
}: {
  work: Work
  lines: Usage[]
  total: number
  locked: boolean
  busy: boolean
  save: (action: Action, amount: number, note: string) => void
}) {
  const { issued, completed, unit, moves, recipe } = work
  const [action, choose] = useState<Action>(!locked ? '退料' : issued > completed ? '完工' : '领料')
  const [amount, set] = useState('')
  const [note, write] = useState('')
  const intact = Math.min(
    issued - completed,
    ...lines.map((l) => Math.floor(onFloor(l, completed, total) / (l.planned / total))),
  )
  const maximum = (k: Action) => (locked && k !== '领料' ? intact : limit(k, work, total, locked))
  const max = maximum(action)
  function preview() {
    const stock = portion(recipe, +amount, 1)
    if (!locked)
      for (const l of lines) {
        const n = Math.min(onFloor(l, completed, total), (l.planned / total) * +amount)
        if (l.key.startsWith('LOT-')) stock.tea[l.key] = n
        else stock.packs[l.key as keyof Stock['packs']] = n
      }
    return describe(stock)
  }
  const valid = Number.isInteger(+amount) && +amount > 0 && +amount <= max
  const closed = !locked && issued === completed
  const label =
    action === '领料' && !issued
      ? '开始生产并领料'
      : action === '完工' && +amount + completed === total
        ? '确认完工核销'
        : '确认' + action
  return (
    <section className="batchPanel">
      <div className="batchHead">
        <h3>生产与核销</h3>
        <b>
          完工 {completed} / {total} {unit}
        </b>
      </div>
      <progress max={total} value={completed} aria-label="完工进度" />
      <p>
        净领料 {issued} {unit} · {locked ? '在制' : '未核销'} {issued - completed} {unit}
        {locked && ' · 待领料 ' + (total - issued) + ' ' + unit}
      </p>
      {completed === total && <p>全部完工，已核销用料及排期。</p>}
      {locked && intact < issued - completed && (
        <p className="costRisk">
          扣除损耗后可完工或退料 {intact} {unit}。请在下方补领缺料。
        </p>
      )}
      {!locked && issued > completed && <p>此单已停止生产，仅可退回未完工的余料。</p>}
      {!closed && (
        <>
          <div className="batchTabs">
            {actions.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={action === k}
                disabled={busy || !maximum(k)}
                onClick={() => {
                  choose(k)
                  set('')
                  write('')
                }}
              >
                {k}
              </button>
            ))}
          </div>
          <div className="batchQty">
            <input
              type="number"
              aria-label="本批数量"
              placeholder={'本批数量（' + unit + '）'}
              min={1}
              max={max}
              step={1}
              inputMode="numeric"
              value={amount}
              disabled={busy || !max}
              onChange={(e) => set(e.target.value)}
            />
            <button type="button" disabled={busy || !max} onClick={() => set(String(max))}>
              全部 {max} {unit}
            </button>
          </div>
          <p>
            {action === '领料'
              ? '按订单配方从锁定库存出库。'
              : action === '完工'
                ? '核销本批已领物料，库存不重复扣减。'
                : locked
                  ? '退回仓库并重新锁定给本单。'
                  : '退回仓库后恢复为可用库存。'}
          </p>
          {valid ? (
            <p className="batchUse">{preview()}</p>
          ) : (
            amount && <p className="bookingAlert">请输入 1 至 {max} 的整数。</p>
          )}
          <input
            placeholder="批次编号或内部说明（选填）"
            aria-label="生产备注"
            disabled={busy}
            value={note}
            maxLength={200}
            onChange={(e) => write(e.target.value)}
          />
          <button
            type="button"
            className="primary"
            disabled={busy || !valid}
            onClick={() => save(action, +amount, note)}
          >
            {label}
          </button>
        </>
      )}
      {!!moves.length && (
        <details>
          <summary>生产流水 · {moves.length} 笔</summary>
          <div>
            {moves.map((m) => (
              <article key={m.revision}>
                <b>
                  {m.action} {m.quantity} {unit}
                </b>{' '}
                · {new Date(m.created).toLocaleString('zh-CN', { hour12: false })}
                <p>{describe(m.stock)}</p>
                {m.note && <p>{m.note}</p>}
              </article>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
