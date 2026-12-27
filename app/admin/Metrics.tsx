import { useEffect, useState } from 'react'
import type { Dashboard } from '../../lib/followup'
import { money } from '../../lib/catalog'
import { marginText, rate } from '../../lib/costs'
import './costing.css'
import { RefreshCw } from 'lucide-react'
import './metrics.css'

function EarningsPanel({ data }: { data: Dashboard }) {
  const settled = data.earnings.filter((x) => !x.quoted)
  const revenue = settled.reduce((s, x) => s + x.revenue, 0)
  const profit = settled.reduce((s, x) => s + x.profit!, 0)
  const waste = settled.reduce((s, x) => s + (x.waste ?? 0), 0)
  return (
    <section className="earnings">
      <h3>完工订单毛利</h3>
      <p className="sub">
        按订单提交日筛选。汇总仅含已录成本及成交金额的 {settled.length} 单，另有{' '}
        {data.earnings.length - settled.length} 单按报价测算、{data.unpriced} 单待补录成本。
      </p>
      <div className="profitGrid">
        <span>
          扣除退款后收入<b>{money(revenue)}</b>
        </span>
        <span>
          损耗成本<b>{money(waste)}</b>
        </span>
        <span>
          订单毛利<b className={profit < 0 ? 'costRisk' : ''}>{money(profit)}</b>
        </span>
        <span>
          综合毛利率<b>{marginText(rate(profit, revenue))}</b>
        </span>
      </div>
      {!!data.earnings.length && (
        <div className="earningsList">
          <div>
            {['订单', '金额', '预估成本', '实际成本', '其中损耗', '毛利', '毛利率'].map((v) => (
              <span key={v}>{v}</span>
            ))}
          </div>
          {data.earnings.map((o) => (
            <div key={o.id}>
              <span>
                {o.id}
                <small>{o.quoted ? '按报价测算' : '已录成交额'}</small>
              </span>
              <span>{money(o.revenue)}</span>
              <span>{o.estimate == null ? '—' : money(o.estimate)}</span>
              <span>{money(o.actual!)}</span>
              <span>{money(o.waste ?? 0)}</span>
              <b className={o.profit! < 0 ? 'costRisk' : ''}>{money(o.profit!)}</b>
              <span>{marginText(o.rate)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
export default function Metrics({ token }: { token: string }) {
  const [days, span] = useState(30),
    [demo, preview] = useState(false),
    [data, render] = useState<Dashboard | null>(null),
    [error, fail] = useState(false),
    [rev, refresh] = useState(0)
  const [focus, mark] = useState<number | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    render(null)
    fail(false)
    mark(null)
    fetch(
      (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/admin/orders?stats=' + days + '&demo=' + Number(demo),
      {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        cache: 'no-store',
        signal: controller.signal,
      },
    )
      .then((res) => {
        if (!res.ok) throw Error()
        return res.json()
      })
      .then((d) => {
        if (!controller.signal.aborted) render(d)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [token, days, demo, rev])
  const peak = Math.max(1, ...(data?.series.map((d) => d.count) ?? []))
  const active = data?.series[focus ?? data.series.length - 1]
  return (
    <div className="metrics">
      <div className="metricFilters">
        <div>
          {[false, true].map((d) => (
            <button key={String(d)} onClick={() => preview(d)} aria-pressed={demo === d}>
              {d ? '演示单' : '正式询价'}
            </button>
          ))}
        </div>
        <div>
          {[7, 30, 90].map((n) => (
            <button key={n} onClick={() => span(n)} aria-pressed={days === n}>
              {n} 天
            </button>
          ))}
        </div>
        <button aria-label="刷新看板" onClick={() => refresh((v) => v + 1)}>
          <RefreshCw />
        </button>
      </div>
      {error ? (
        <p role="alert">暂时无法加载看板，请刷新。</p>
      ) : !data ? (
        <p>正在汇总…</p>
      ) : (
        <>
          <p className="sub">
            按北京时间提交日统计，含已关闭订单。询价金额为提交时预估，未扣减取消金额，未计入税运。
            {!data.orders && (!demo ? '暂无正式询价，可切换到演示单。' : '暂无演示单。')}
          </p>
          <div className="metricTotals">
            {['预估询价总额', '采购单', '采购套数', '待审批打样'].map((s, i) => (
              <section key={s}>
                <span>{s}</span>
                <strong>{[money(data.total), data.orders, data.sets, data.pending][i]}</strong>
              </section>
            ))}
          </div>
          <EarningsPanel data={data} />
          <section className="trend">
            <div>
              <h3>每日询价单量</h3>
              <span>
                {active?.date}　{active?.count} 单 · {money(active?.value ?? 0)}
              </span>
            </div>
            <div className="daily">
              {data.series.map((d, i) => (
                <button
                  key={d.date}
                  aria-label={d.date + ' ' + d.count + ' 单'}
                  onFocus={() => mark(i)}
                  onMouseEnter={() => mark(i)}
                  onClick={() => mark(i)}
                  aria-pressed={focus === i}
                >
                  <i style={{ height: d.count ? Math.max(3, (d.count * 100) / peak) + '%' : '2px' }} />
                </button>
              ))}
            </div>
            <div>
              <small>{data.series[0].date}</small>
              <small>今日</small>
            </div>
          </section>
          <div className="metricSplit">
            {[data.states, data.packs].map((rows, i) => (
              <section key={i}>
                <h3>{i ? '包装需求 · 套' : '跟进状态 · 单'}</h3>
                {!rows.length && <p className="sub">该时段暂无记录</p>}
                {rows.map((r) => (
                  <div className="rank" key={r.name}>
                    <span>{r.name}</span>
                    <div>
                      <i
                        style={{ width: (100 * r.count) / Math.max(1, i ? data.sets : data.orders) + '%' }}
                      />
                    </div>
                    <b>{r.count}</b>
                  </div>
                ))}
                {!i && <p className="sub">采购邮件异常或待核查　{data.errors} 单</p>}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
