'use client'
import { useState, useRef, useEffect } from 'react'
import { Wallet, ImagePlus, ReceiptText } from 'lucide-react'
import { money } from '../lib/catalog'
import type { Ticket } from '../lib/customer'
import type { Detail } from '../lib/followup'
import {
  methods,
  installment,
  refundable,
  toFen,
  type Method,
  type Account,
  type Voucher,
  type Posting,
  type FinanceTotals,
} from '../lib/billing'
import { photoLimit } from '../lib/service'
import s from './Shipping.module.css'
import b from './Billing.module.css'
const date = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', {
    hour12: false,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const yuan = (n: number) => (n / 100).toFixed(2)
type Save = (d: Posting) => void
function Split({ initial }: { initial: number }) {
  const [rate, set] = useState(String(initial))
  return (
    <div className={b.split}>
      <label>
        定金比例（%）
        <input
          name="percent"
          type="number"
          min={0}
          max={100}
          required
          value={rate}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <label>
        尾款比例（%）
        <input readOnly value={rate && +rate >= 0 && +rate <= 100 ? 100 - Number(rate) : ''} />
      </label>
    </div>
  )
}
export function FinanceBar({
  totals: t,
  busy,
  save,
  filter,
  select,
}: {
  totals: FinanceTotals
  busy: boolean
  save: (p: number) => void
  filter: string
  select: (s: string) => void
}) {
  return (
    <section className={b.bar}>
      <div className={b.top}>
        <b>
          <Wallet size={17} />
          财务对账
        </b>
        <button
          type="button"
          onClick={() => select(filter === '凭证待核' ? '' : '凭证待核')}
          aria-pressed={filter === '凭证待核'}
        >
          凭证待核 {t.verifying}
        </button>
        <details key={t.defaultRate}>
          <summary>
            默认定金 {t.defaultRate}% · 尾款 {100 - t.defaultRate}%
          </summary>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              save(Number(new FormData(e.currentTarget).get('percent')))
            }}
          >
            <Split initial={t.defaultRate} />
            <small>仅对之后首次确认的订单生效。</small>
            <button className="primary" disabled={busy}>
              保存默认比例
            </button>
          </form>
        </details>
      </div>
      <div className={b.totals}>
        {(
          [
            ['应收', t.due],
            ['净实收', t.paid],
            ['未收', t.unpaid],
            ['累计收款', t.collected],
            ['已退款', t.refundsPaid],
            ['待退款', t.excess],
          ] as const
        ).map(([name, n]) => (
          <span key={name}>
            {name}
            <b>{money(n)}</b>
          </span>
        ))}
      </div>
      <small>
        {t.source === 'demo' ? '仅演示单' : t.source === 'live' ? '仅正式单' : '全部类型，含演示单'} ·
        按筛选结果汇总。应收已扣售后抵减，未录成交额时按报价。
      </small>
    </section>
  )
}
function Figures({ a, admin }: { a: Account; admin: boolean }) {
  const { deposit, final, depositLeft, finalLeft } = installment(a)
  const ratio = a.due ? Math.floor((Math.max(0, Math.min(a.paid, a.due)) * 100) / a.due) : 100
  return (
    <>
      <div className={s.heading}>
        <Wallet />
        <h3>{admin ? '收款与对账' : '付款进度'}</h3>
        <strong data-risk={!!a.excess}>
          {!admin && a.paymentState === '未收款'
            ? '未付款'
            : !admin && a.paymentState === '部分收款'
              ? '部分付款'
              : (a.paymentState ?? '已终止')}
        </strong>
      </div>
      <div className={s.numbers}>
        <span>
          {admin ? '应收' : '应付'}
          <b>{money(a.due)}</b>
        </span>
        <span>
          {admin ? '净实收' : '已付净额'}
          <b>{money(a.paid)}</b>
        </span>
        <span>
          {admin ? '未收' : '待付'}
          <b>{money(a.unpaid)}</b>
        </span>
      </div>
      {!!a.active && (
        <>
          <p className={s.date}>
            {a.estimated ? '按报价' : '成交金额'} {money(a.gross)}
            {a.credit > 0 && ' · 售后抵减 ' + money(a.credit)}
          </p>
          <div className={b.progress}>
            <progress aria-label="已支付比例" max={100} value={ratio} />
            <b>{ratio}%</b>
          </div>
          <div className={b.parts}>
            <div>
              <b>定金 {a.percent}%</b>
              <span>{money(deposit)}</span>
              <small>{depositLeft ? '待付 ' + money(depositLeft) : '已付清'}</small>
            </div>
            <div>
              <b>尾款 {100 - a.percent}%</b>
              <span>{money(final)}</span>
              <small>{finalLeft ? '待付 ' + money(finalLeft) : '已付清'}</small>
            </div>
          </div>
        </>
      )}
      <p className={s.date}>
        累计收款 {money(a.collected)} · 已退款 {money(a.refundsPaid)}
      </p>
      {!!a.excess && <p className={b.warn}>待退款 {money(a.excess)}</p>}
      {a.paid < 0 && <p className={b.warn}>历史退款尚未匹配收款，请联系厂家核对流水。</p>}
    </>
  )
}
function Ledger({ a }: { a: Account }) {
  return a.entries.length ? (
    <details className={b.ledger}>
      <summary>收退款明细 · {a.entries.length} 笔</summary>
      {a.entries.map((e) => (
        <article key={e.num}>
          <div className={s.head}>
            <b>
              {e.kind} · {e.method}
            </b>
            <b>
              {e.kind === '收款' ? '+' : '−'}
              {money(e.amount)}
            </b>
          </div>
          <small>
            {date(e.created)}
            {e.service ? ' · 售后 #' + e.service : e.voucher ? ' · 凭证 #' + e.voucher : ''}
          </small>
          {e.reference && <p>流水号 {e.reference}</p>}
        </article>
      ))}
    </details>
  ) : null
}
function Tender({ limit, refund = false }: { limit: number; refund?: boolean }) {
  return (
    <>
      <label>
        {refund ? '退款金额' : '付款金额'}（元）
        <input
          name="amount"
          inputMode="decimal"
          type="number"
          step="0.01"
          required
          min="0.01"
          max={yuan(limit)}
          placeholder={'最多 ' + money(limit)}
        />
      </label>
      <select name="method" aria-label={refund ? '退款方式' : '付款方式'}>
        {methods.map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <input
        name="reference"
        aria-label="交易流水号"
        placeholder="交易流水号或收据编号"
        required
        maxLength={80}
      />
    </>
  )
}
function Proof({
  v,
  id,
  token,
  busy,
  save,
  canApprove,
}: {
  v: Voucher
  id: string
  token: string
  busy: boolean
  save?: Save
  canApprove: boolean
}) {
  const [url, set] = useState(''),
    [error, fail] = useState(''),
    [large, toggle] = useState(false)
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  async function load() {
    if (url) {
      set('')
      return
    }
    try {
      fail('')
      const path = save ? '/api/admin/orders?id=' + id + '&' : '/api/customer?'
      const r = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + path + 'voucher=' + v.num, {
        method: save ? 'GET' : 'POST',
        headers: { 'X-Order': id, Authorization: 'Bearer ' + token },
      })
      if (!r.ok) throw Error()
      set(URL.createObjectURL(await r.blob()))
    } catch {
      fail('凭证读取失败，请重试。')
    }
  }
  return (
    <article className={s.parcel}>
      <div className={s.head}>
        <b>
          凭证 #{v.num} · {money(v.amount)}
        </b>
        <strong data-risk={v.status !== '已确认'}>{v.status}</strong>
      </div>
      <p className={s.date}>
        {date(v.created)} · {v.method}
        <br />
        {v.reference}
      </p>
      <button type="button" className={s.link} onClick={load}>
        <ReceiptText />
        {url ? '收起凭证' : '查看付款凭证'}
      </button>
      {error && <p role="alert">{error}</p>}
      {url && (
        <button type="button" className={b.image} aria-pressed={large} onClick={() => toggle(!large)}>
          <img src={url} alt={'付款凭证 ' + v.num} />
        </button>
      )}
      {v.reason && <p className={b.warn}>退回原因 · {v.reason}</p>}
      {v.status === '待核实' && save && (
        <>
          {canApprove ? (
            <button
              className={s.submit}
              disabled={busy || !url}
              onClick={() =>
                save({
                  action: '收款',
                  voucher: v.num,
                  reference: v.reference,
                  method: v.method as Method,
                  amount: v.amount,
                })
              }
            >
              确认到账 {money(v.amount)}
            </button>
          ) : (
            <p className={b.warn}>请退回此凭证，当前余额无法入账。</p>
          )}
          <small>请查看凭证并核对实际到账流水，确认后自动记账。</small>
          <details className={s.editor}>
            <summary>退回凭证</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                save({
                  action: '退回凭证',
                  voucher: v.num,
                  reason: String(new FormData(e.currentTarget).get('reason')),
                })
              }}
            >
              <input
                name="reason"
                aria-label="退回原因"
                maxLength={240}
                placeholder="说明原因（客户可见）"
                required
              />
              <button className={s.submit} disabled={busy}>
                确认退回
              </button>
            </form>
          </details>
        </>
      )}
    </article>
  )
}
function ProofList({
  a,
  id,
  token,
  busy,
  save,
}: {
  a: Account
  id: string
  token: string
  busy: boolean
  save?: Save
}) {
  const card = (v: Voucher) => (
    <Proof
      key={v.num}
      v={v}
      id={id}
      token={token}
      busy={busy}
      save={save}
      canApprove={!!a.active && v.amount <= a.unpaid}
    />
  )
  const done = a.vouchers.filter((v) => v.status !== '待核实')
  return (
    <>
      {a.vouchers.filter((v) => v.status === '待核实').map(card)}
      {!!done.length && (
        <details className={b.ledger}>
          <summary>
            已处理凭证 · {done.length} 张{done[0].status === '已退回' ? ' · 最近一张已退回' : ''}
          </summary>
          {done.map(card)}
        </details>
      )}
    </>
  )
}
export function BuyerBilling({
  data: a,
  ticket,
  busy,
  send,
}: {
  data: Account
  ticket: Ticket
  busy: boolean
  send: (f: FormData) => Promise<string>
}) {
  const [open, toggle] = useState(false),
    [file, set] = useState<File>(),
    [error, fail] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const left = a.unpaid - a.vouchers.reduce((n, v) => n + (v.status === '待核实' ? v.amount : 0), 0)
  return (
    <section className={s.card}>
      <Figures a={a} admin={false} />
      {!!a.active && left > 0 && (
        <>
          <button
            className={open ? s.link : s.submit}
            type="button"
            disabled={busy}
            onClick={() => {
              toggle(!open)
              set(undefined)
              fail('')
            }}
          >
            {open ? '取消填写' : '上传付款凭证'}
          </button>
          {open && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (!file || busy) return
                const f = new FormData(e.currentTarget)
                f.set('image', file)
                const message = await send(f)
                fail(message)
                if (!message) {
                  toggle(false)
                  set(undefined)
                }
              }}
            >
              <Tender limit={left} />
              <input
                hidden
                type="file"
                ref={picker}
                accept="image/jpeg,image/png,image/webp"
                aria-label="选择付款凭证"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  if (!f.size || f.size > photoLimit) {
                    set(undefined)
                    fail('图片不能为空或超过 6 MB。')
                    return
                  }
                  set(f)
                  fail('')
                }}
              />
              <button type="button" className={s.addPhoto} onClick={() => picker.current?.click()}>
                <ImagePlus />
                {file ? '重新选择图片' : '选择凭证图片'}
              </button>
              {file && <small>{file.name}</small>}
              <small>单张 JPG、PNG 或 WebP，最大 6 MB。请遮挡无关账户信息。厂家核实后才计入已付。</small>
              {error && <p role="alert">{error}</p>}
              <button className={s.submit} disabled={busy || !file}>
                提交付款凭证
              </button>
            </form>
          )}
        </>
      )}
      {!!a.verifying && <p className={s.date}>有 {a.verifying} 张凭证待核实，请勿重复付款。</p>}
      <ProofList a={a} id={ticket.id} token={ticket.tracking} busy={busy} />
      <Ledger a={a} />
    </section>
  )
}
function CashForm({
  limit,
  service,
  busy,
  save,
}: {
  limit: number
  service?: number
  busy: boolean
  save: Save
}) {
  const refund = service !== undefined
  return (
    <details className={s.editor}>
      <summary>
        {refund ? (service ? '售后 #' + service + ' · ' : '') + '登记退款' : '登记收款'} · 最多 {money(limit)}
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          save({
            action: refund ? '退款' : '收款',
            amount: toFen(String(f.get('amount'))),
            method: f.get('method') as Method,
            reference: String(f.get('reference')),
            service: service || undefined,
          })
        }}
      >
        <Tender limit={limit} refund={refund} />
        <small>仅登记已发生的线下交易，不会发起转账。请核对金额及流水号。</small>
        <button className={s.submit} disabled={busy}>
          确认登记{refund ? '退款' : '收款'}
        </button>
      </form>
    </details>
  )
}
export function AdminBilling({
  order,
  token,
  busy,
  save,
}: {
  order: Detail
  token: string
  busy: boolean
  save: Save
}) {
  const a = order.billing!
  return (
    <section className={s.card}>
      <Figures a={a} admin />
      {!!a.active && (
        <details className={s.editor}>
          <summary>调整成交金额和定金比例</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              save({
                action: '付款约定',
                percent: Number(f.get('percent')),
                gross: f.get('gross') ? toFen(String(f.get('gross'))) : null,
              })
            }}
          >
            <label>
              成交金额（抵减前，元）
              <input
                name="gross"
                type="number"
                step="0.01"
                min="0"
                max="10000000000"
                defaultValue={a.estimated ? '' : yuan(a.gross)}
                placeholder={'留空按报价 ' + money(order.total)}
              />
            </label>
            <Split initial={a.percent} />
            <small>先冲抵定金，再冲抵尾款。售后抵减优先减少尾款。</small>
            <button className={s.submit} disabled={busy || !!a.verifying}>
              保存付款约定
            </button>
          </form>
        </details>
      )}
      <ProofList a={a} id={order.id} token={token} busy={busy} save={save} />
      {!!a.active && !a.verifying && a.unpaid > 0 && <CashForm limit={a.unpaid} busy={busy} save={save} />}
      {a.active
        ? order.services.map((c) => {
            const limit = refundable(a, c.num, c.refund)
            return limit > 0 ? (
              <CashForm key={c.num} limit={limit} service={c.num} save={save} busy={busy} />
            ) : null
          })
        : a.excess > 0 && <CashForm service={0} limit={a.excess} save={save} busy={busy} />}
      <Ledger a={a} />
    </section>
  )
}
