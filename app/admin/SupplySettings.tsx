'use client'
import { useEffect, useState } from 'react'
import type { Catalog } from '../../lib/catalog'
import { rateLabels, timeLabels, stockLabels, type FactorySupply, type Settings } from '../../lib/supply'
import { Button } from '../ui/button'
import { PriceField } from './Costing'

const url = (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/admin/supply'
async function request(token: string, data?: FactorySupply, signal?: AbortSignal): Promise<FactorySupply> {
  const res = await fetch(url, {
    method: data ? 'PUT' : 'GET',
    signal,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: data
      ? JSON.stringify({
          settings: data.settings,
          edition: data.edition,
          revision: data.revision,
          costs: data.costs,
        })
      : undefined,
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || '读取供货设置失败。')
  return result
}
type Key = Exclude<keyof Settings, 'tea'>
function ScheduleBoard({ saved }: { saved: FactorySupply }) {
  const { days, orders } = saved.overview
  const rate = saved.settings
  function load(n: number, max: number) {
    return (
      <td>
        {n} / {max}
        <progress value={n} max={max || 1} />
      </td>
    )
  }
  return (
    <section className="scheduleBoard">
      <h3>
        生产排期 <small>{orders.length} 单已锁定</small>
      </h3>
      {!orders.length ? (
        <p className="sub">暂无锁定订单。采购订单确认后，系统会按生产日期分配每日剩余产能。</p>
      ) : (
        <>
          <p className="sub">按已保存的产能显示今天起有排产的日期，未列出的日期尚未占用。</p>
          {days.length > 0 && (
            <div className="scheduleScroll">
              <table>
                <thead>
                  <tr>
                    <th>生产日</th>
                    <th>饼茶（饼）</th>
                    <th>散茶（包）</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((d) => (
                    <tr key={d.date}>
                      <td>{d.date}</td>
                      {load(d.cake, rate.cakeRate)}
                      {load(d.loose, rate.looseRate)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <details>
            <summary>查看已锁定订单</summary>
            <div className="scheduleScroll">
              {orders.map((o) => (
                <p key={o.id}>
                  <b>
                    {o.id} · {o.units} {o.line === 'cake' ? '饼' : '包'}
                  </b>
                  <br />
                  生产 {o.first}
                  {o.last !== o.first && ' 至 ' + o.last} · 预计 {o.eta} 到货
                </p>
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  )
}
export default function SupplySettings({ book, token }: { book: Catalog; token: string }) {
  const [saved, setSaved] = useState<FactorySupply>()
  const [data, setData] = useState<FactorySupply>()
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const [message, note] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request(token, undefined, controller.signal)
      .then((s) => {
        if (s.edition !== book.edition) throw Error('商品目录已变更，请刷新后台。')
        setSaved(s)
        setData(s)
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message)
      })
    return () => controller.abort()
  }, [token, book.edition])
  if (!data) return <p role={error ? 'alert' : 'status'}>{error || '正在读取供货设置…'}</p>
  const r = data.settings
  const { locked } = data.overview
  const price = (key: string, label: string) => (
    <PriceField
      key={key}
      label={label}
      value={data.costs[key]}
      change={(n) => {
        note('')
        fail('')
        setData({ ...data, costs: { ...data.costs, [key]: n } })
      }}
    />
  )
  const update = (part: Partial<Settings>) => {
    fail('')
    note('')
    setData({ ...data, settings: { ...r, ...part } })
  }
  function number(
    label: string,
    value: number,
    change: (n: number) => void,
    max = 1000000000,
    used?: number,
  ) {
    return (
      <label key={label}>
        {label}
        <input
          aria-label={label}
          type="number"
          required
          inputMode="numeric"
          min={0}
          step={1}
          max={max}
          value={Number.isFinite(value) ? value : ''}
          placeholder="待录入"
          onChange={(e) => change(e.target.valueAsNumber)}
        />
        {used !== undefined && (
          <small className={value < used ? 'shortStock' : ''}>
            锁定 {used} · 可用 {Number.isFinite(value) ? value - used : '待录入'}
          </small>
        )}
      </label>
    )
  }
  function fields(labels: Partial<Record<Key, string>>, days = false) {
    return (
      <div className="fields">
        {(Object.keys(labels) as Key[]).map((k) =>
          number(
            labels[k] + (days ? '（天）' : ''),
            r[k],
            (n) => update({ [k]: n }),
            days ? 365 : undefined,
            k in stockLabels ? (locked.packs[k as keyof typeof stockLabels] ?? 0) : undefined,
          ),
        )}
      </div>
    )
  }
  return (
    <form
      className="pricing supplyForm"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        fail('')
        note('')
        try {
          const next = await request(token, data)
          setSaved(next)
          setData(next)
          note('供货设置已保存，新的交期测算已生效。')
        } catch (e) {
          fail(e instanceof Error ? e.message : '保存失败，请重试。')
        } finally {
          setBusy(false)
        }
      }}
    >
      <fieldset disabled={busy}>
        {saved && <ScheduleBoard saved={saved} />}
        <details className="rateCard" key={saved?.revision}>
          <summary>内部成本设置 · 仅厂家可见</summary>
          <p className="sub">
            按确认时的成本计算预估值，调价仅影响新确认的订单。空白表示待补录，零成本请填
            0。下方保存供货设置时一并保存。
          </p>
          <div className="fields">
            {price('cake', '饼茶加工等费用（元/饼）')}
            {price('loose', '散茶加工等费用（元/包）')}
            {Object.entries(stockLabels).map(([k, v]) => price(k, v + '（元/件）'))}
          </div>
          <h3>原料成本（元/千克）</h3>
          <div className="fields">
            {book.lots.map((l) =>
              price(l.id, l.origin + ' ' + l.year + ' ' + l.process + ' · ' + l.id + ' 成本'),
            )}
          </div>
        </details>
        <h3>产线与排期</h3>
        {data.demo && (
          <p role="status">目前使用示例数据。请核实所有库存和排期后再保存，保存后将用于客户询价。</p>
        )}
        <p className="sub">
          两条产线独立排产，同一天可分配给多笔订单。日产能不能低于已排用量，无排产时填 0 可暂停产线。
        </p>
        {fields(rateLabels)}
        <h3>生产与配送周期</h3>
        <p className="sub">
          排队只需填写额外等待天数，系统自动计入已确认订单占用的产能。打样、礼盒、烫金仅在选用时各计一次，运输按统一时长估算。
        </p>
        {fields(timeLabels, true)}
        <h3>包装总库存（件）</h3>
        <p className="sub">
          请填写包含已锁定数量的总库存。每饼需一张棉纸，每包需一个袋子。礼盒按采购套数计算。
        </p>
        {fields(stockLabels)}
        <h3>批次原料总库存（克）</h3>
        <p className="sub">
          饼茶与散茶共用原料。可用量为总库存减去已锁定数量，询价不占库存。新批次在录入库存前需人工确认。
        </p>
        <div className="fields">
          {book.lots.map((l) =>
            number(
              l.origin + ' ' + l.year + ' ' + l.process + ' · ' + l.id + (l.enabled ? '' : '（已下架）'),
              r.tea[l.id],
              (n) => update({ tea: { ...r.tea, [l.id]: n } }),
              undefined,
              locked.tea[l.id] ?? 0,
            ),
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <div className="modelActions">
          <button
            type="button"
            disabled={data === saved}
            onClick={() => {
              setData(saved)
              fail('')
              note('')
            }}
          >
            撤销未保存更改
          </button>
          <Button className="primary" type="submit" disabled={busy || (!data.demo && data === saved)}>
            {busy ? '正在保存…' : '保存供货设置'}
          </Button>
        </div>
      </fieldset>
    </form>
  )
}
