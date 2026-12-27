'use client'
import { useState } from 'react'
import { Truck, Copy, Check } from 'lucide-react'
import {
  allowedStages,
  type Parcel,
  type Dispatch,
  type Shipping,
  type Update,
  type Stage,
} from '../lib/shipping'
import styles from './Shipping.module.css'

const date = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    year: 'numeric',
  })
type Props = { data: Shipping; unit: string; busy: boolean }
type Save = (payload: Dispatch | Update) => void

function Summary({ data, unit, admin }: { data: Shipping; unit: string; admin: boolean }) {
  const pending = data.stocked - data.shipped
  const incoming = data.parcels.filter((p) => p.service && !p.received).reduce((n, p) => n + p.quantity, 0)
  return (
    <>
      <div className={styles.heading}>
        <Truck />
        <h3>{admin ? '成品与发货' : '物流进度'}</h3>
        <strong>{data.status}</strong>
      </div>
      {admin && (
        <p className={styles.date}>
          {date(data.created)} · 完工入库 {data.stocked} {unit}
        </p>
      )}
      <div className={styles.numbers}>
        <span>
          {admin ? '成品在库' : '待发货'}
          <b>
            {admin ? data.available : pending} {unit}
          </b>
        </span>
        <span>
          待收货
          <b>
            {data.shipped - data.received + incoming} {unit}
          </b>
        </span>
        <span>
          已收货
          <b>
            {data.received} {unit}
          </b>
        </span>
      </div>
      {admin && data.recovery > 0 && (
        <p className={styles.date}>
          在库含合格退品 {data.recovery} {unit}，原单待发 {pending} {unit}。
        </p>
      )}
      {incoming > 0 && (
        <p className={styles.date}>
          待收货含售后包裹 {incoming} {unit}，已收货按原单统计。
        </p>
      )}
    </>
  )
}

function PackageCard({ p, unit, children }: { p: Parcel; unit: string; children?: React.ReactNode }) {
  const [copied, mark] = useState('')
  const latest = p.events[0]
  return (
    <article className={styles.parcel}>
      <div className={styles.head}>
        <b>
          {p.service ? '售后 #' + p.service + ' · ' : ''}包裹 {p.seq} · {p.quantity} {unit}
        </b>
        <strong data-risk={latest.stage === '物流异常'}>{p.received ? '已收货' : latest.stage}</strong>
      </div>
      <div className={styles.code}>
        <span>
          {p.carrier} · {p.waybill}
        </span>
        <button
          type="button"
          aria-label={'复制包裹 ' + p.seq + ' 运单号'}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(p.waybill)
              mark('已复制')
            } catch {
              mark('请长按单号复制')
            }
            setTimeout(() => mark(''), 2000)
          }}
        >
          {copied === '已复制' ? <Check /> : <Copy />}
          {copied}
        </button>
      </div>
      <p className={styles.date}>
        {date(latest.created)} {latest.description}
      </p>
      <details>
        <summary>物流轨迹 · {p.events.length} 条</summary>
        <ol>
          {p.events.map((event, i) => (
            <li key={i}>
              <b>{event.stage}</b>
              <small>{date(event.created)}</small>
              {event.description && <p>{event.description}</p>}
            </li>
          ))}
        </ol>
      </details>
      {children}
    </article>
  )
}

function TraceEditor({ p, busy, save }: { p: Parcel; busy: boolean; save: Save }) {
  const options = allowedStages(p.events[0].stage)
  const [stage, choose] = useState<Stage>(options.find((x) => x !== p.events[0].stage) ?? options[0])
  const [description, write] = useState('')
  if (!options.length) return p.received ? null : <p className={styles.date}>已送达，等待客户确认收货。</p>
  return (
    <details className={styles.editor}>
      <summary>更新物流</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) save({ action: 'track', seq: p.seq, stage, description })
        }}
      >
        <select
          aria-label="物流状态"
          value={stage}
          onChange={(e) => choose(e.target.value as Stage)}
          disabled={busy}
        >
          {options.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <input
          aria-label="物流说明"
          value={description}
          onChange={(e) => write(e.target.value)}
          maxLength={160}
          disabled={busy}
          placeholder="物流说明（客户可见）"
        />
        <button className={styles.submit} disabled={busy}>
          保存物流进度
        </button>
      </form>
    </details>
  )
}

export function Warehouse({
  data,
  unit,
  busy,
  save,
  closed,
}: {
  data: Shipping
  unit: string
  busy: boolean
  save: Save
  closed: boolean
}) {
  const pending = data.stocked - data.shipped
  const [quantity, set] = useState('')
  const [carrier, name] = useState('')
  const [waybill, track] = useState('')
  const valid =
    Number.isInteger(+quantity) &&
    +quantity > 0 &&
    +quantity <= pending &&
    carrier.trim() &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/.test(waybill.trim())
  return (
    <section className={styles.card}>
      <Summary data={data} unit={unit} admin />
      {closed ? (
        <p>订单已关闭。</p>
      ) : (
        pending > 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (valid && !busy) save({ action: 'ship', quantity: +quantity, carrier, waybill })
            }}
          >
            <div className={styles.qty}>
              <input
                type="number"
                aria-label="本批发货数量"
                min={1}
                max={pending}
                step={1}
                inputMode="numeric"
                placeholder={'本批发货数量（' + unit + '）'}
                value={quantity}
                disabled={busy}
                onChange={(e) => set(e.target.value)}
              />
              <button type="button" disabled={busy} onClick={() => set(String(pending))}>
                全部 {pending} {unit}
              </button>
            </div>
            <input
              list="carrier-options"
              aria-label="物流公司"
              placeholder="物流公司"
              maxLength={40}
              value={carrier}
              disabled={busy}
              onChange={(e) => name(e.target.value)}
            />
            <datalist id="carrier-options">
              {[
                '顺丰速运',
                '京东物流',
                '中通快递',
                '圆通速递',
                '韵达快递',
                '申通快递',
                '邮政 EMS',
                '德邦快递',
              ].map((x) => (
                <option value={x} key={x} />
              ))}
            </datalist>
            <input
              aria-label="物流单号"
              placeholder="物流单号"
              autoComplete="off"
              maxLength={64}
              value={waybill}
              disabled={busy}
              onChange={(e) => track(e.target.value)}
            />
            {waybill && !/^[A-Za-z0-9][A-Za-z0-9_-]{3,63}$/.test(waybill.trim()) && (
              <small>请输入 4–64 位单号，可含字母、数字、连字符和下划线。</small>
            )}
            {!!quantity && (+quantity > pending || +quantity < 1 || !Number.isInteger(+quantity)) && (
              <small>数量须为 1 到 {pending} 的整数。</small>
            )}
            <button className={styles.submit} disabled={busy || !valid}>
              确认出库并发货
            </button>
          </form>
        )
      )}
      {data.parcels.map((p) => (
        <PackageCard p={p} key={p.seq} unit={unit}>
          {(!closed || !!p.service) && <TraceEditor p={p} busy={busy} save={save} />}
        </PackageCard>
      ))}
    </section>
  )
}

export function DeliveryProgress({
  data,
  unit,
  busy,
  receive,
}: {
  data: Shipping
  unit: string
  busy: boolean
  receive: (seq: number) => Promise<boolean>
}) {
  const [selected, select] = useState<number>()
  return (
    <section className={styles.card}>
      <Summary data={data} unit={unit} admin={false} />
      {!data.shipped && <p>成品已入库，厂家发货后将在这里显示物流单号。</p>}
      {data.parcels.map((p) => (
        <PackageCard p={p} key={p.seq} unit={unit}>
          {!p.received &&
            (selected === p.seq ? (
              <div className={styles.confirm}>
                <p>
                  已收到包裹 {p.seq} 的全部 {p.quantity} {unit} 商品？确认后无法撤回。
                </p>
                <div className={styles.qty}>
                  <button type="button" disabled={busy} onClick={() => select(undefined)}>
                    暂不确认
                  </button>
                  <button
                    className={styles.submit}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (await receive(p.seq)) select(undefined)
                    }}
                  >
                    已收到本包裹
                  </button>
                </div>
              </div>
            ) : (
              <button
                className={styles.submit}
                type="button"
                aria-label={'确认收货 · 包裹 ' + p.seq}
                disabled={busy}
                onClick={() => select(p.seq)}
              >
                确认收货
              </button>
            ))}
        </PackageCard>
      ))}
    </section>
  )
}
