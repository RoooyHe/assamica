'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PackageOpen, Images, X } from 'lucide-react'
import { money } from '../lib/catalog'
import { kinds, remaining, photoLimit, type Case, type Handling } from '../lib/service'
import type { Ticket, Progress } from '../lib/customer'
import type { Detail } from '../lib/followup'
import styles from './Shipping.module.css'

const base = process.env.NEXT_PUBLIC_BASE_PATH || ''
const date = (n: number) =>
  new Date(n).toLocaleString('zh-CN', {
    hour12: false,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
type Access = { id: string; token: string; admin: boolean }
function Photo({ file, index }: { file: Blob; index: number }) {
  const [url, set] = useState('')
  const [large, toggle] = useState(false)
  useEffect(() => {
    const src = URL.createObjectURL(file)
    set(src)
    return () => URL.revokeObjectURL(src)
  }, [file])
  return url ? (
    <button type="button" aria-pressed={large} onClick={() => toggle(!large)}>
      <img src={url} alt={'问题照片 ' + (index + 1)} />
    </button>
  ) : null
}
function Evidence({ item, access }: { item: Case; access: Access }) {
  const [files, show] = useState<Blob[]>([])
  const [status, say] = useState('')
  if (!item.photos) return null
  async function open() {
    if (files.length) {
      show([])
      return
    }
    say('加载中…')
    try {
      const blobs = await Promise.all(
        Array.from({ length: item.photos }, async (_, i) => {
          const path = access.admin ? '/api/admin/orders?id=' + access.id + '&' : '/api/customer?'
          const res = await fetch(base + path + 'photo=' + item.num + '&position=' + i, {
            method: access.admin ? 'GET' : 'POST',
            headers: { Authorization: 'Bearer ' + access.token, 'X-Order': access.id },
          })
          if (!res.ok) throw Error()
          return res.blob()
        }),
      )
      show(blobs)
      say('')
    } catch {
      say('照片加载失败，请重试。')
    }
  }
  return (
    <div>
      <button type="button" className={styles.link} onClick={open} disabled={status === '加载中…'}>
        <Images />
        {files.length ? '收起照片' : '查看问题照片 · ' + item.photos + ' 张'}
      </button>
      {status && <small>{status}</small>}
      <div className={styles.photos}>
        {files.map((f, i) => (
          <Photo key={i} file={f} index={i} />
        ))}
      </div>
    </div>
  )
}

function RecordCard({
  item: c,
  unit,
  access,
  children,
}: {
  item: Case
  unit: string
  access: Access
  children: ReactNode
}) {
  return (
    <article className={styles.parcel}>
      <div className={styles.head}>
        <b>
          #{c.num} · {c.kind} {c.quantity} {unit}
        </b>
        <strong data-risk={c.stage === '已拒绝' || c.stage === '待审核'}>{c.stage}</strong>
      </div>
      <p className={styles.date}>
        原包裹 {c.seq} · {date(c.created)} 申请
      </p>
      <p>{c.reason}</p>
      <Evidence access={access} item={c} />
      {c.reviewed && (
        <div className={styles.confirm}>
          <small>{date(c.reviewed)} · 厂家回复</small>
          <p>{c.reply}</p>
        </div>
      )}
      {c.tracking && (
        <p>
          寄回 · {c.sender} {c.tracking}
        </p>
      )}
      {c.returned && (
        <p>
          {date(c.returned)} 已验收
          {access.admin &&
            ' · 合格 ' + c.good + ' · 报损 ' + (c.quantity - c.good) + ' · 费用 ' + money(c.fee!)}
          {c.kind === '退货' && ' · 售后抵减 ' + money(c.refund)}
        </p>
      )}
      {c.outSeq && (
        <p>
          已发出包裹 {c.outSeq}，详见物流记录。
          {access.admin && '领用退品 ' + c.fromStock + ' ' + unit + ' · 支出 ' + money(c.extra!)}
        </p>
      )}
      {children}
    </article>
  )
}
function Waybill({ label }: { label: string }) {
  return (
    <>
      <input
        required
        name="carrier"
        maxLength={40}
        placeholder={label + '物流公司'}
        aria-label={label + '物流公司'}
      />
      <input
        required
        name="waybill"
        minLength={4}
        maxLength={64}
        pattern="[A-Za-z0-9][A-Za-z0-9_\-]{3,63}"
        placeholder={label + '运单号'}
        aria-label={label + '运单号'}
      />
    </>
  )
}
type Submit = (data: FormData | { num: number; carrier: string; waybill: string }) => Promise<string>
export function BuyerService({
  order,
  ticket,
  busy,
  send,
}: {
  order: Progress
  ticket: Ticket
  busy: boolean
  send: Submit
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [previous, start] = useState<number | null>(null)
  const expanded = previous !== null
  const [seq, pick] = useState(0)
  const [kind, choose] = useState<string>('退货')
  const [files, attach] = useState<File[]>([])
  const [error, fail] = useState('')
  const items = order.services,
    unit = order.purchaseUnit
  const options = order
    .shipping!.parcels.filter((p) => !p.service && p.received)
    .map((p) => ({ ...p, left: remaining(items, p.seq, p.quantity) }))
    .filter((p) => p.left > 0)
  const parcel = options.find((p) => p.seq === seq) ?? options[0]
  const reset = () => {
    start(null)
    attach([])
    fail('')
  }
  return (
    <section className={styles.card}>
      <div className={styles.heading}>
        <PackageOpen />
        <h3>退换与补发</h3>
        {(expanded || parcel) && (
          <button
            type="button"
            className={styles.link}
            disabled={busy}
            onClick={() => {
              if (expanded) return reset()
              pick(parcel.seq)
              start(items.length)
            }}
          >
            {expanded ? '取消填写' : '申请售后'}
          </button>
        )}
      </div>
      {!items.length && !expanded && <p className={styles.date}>签收后可按包裹申请退货、换货或补发。</p>}
      {expanded && (previous !== items.length || parcel?.seq !== seq) ? (
        <p role="alert">售后记录已变化，请核对后取消填写并重新申请。</p>
      ) : (
        expanded &&
        parcel && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (busy) return
              const form = new FormData(e.currentTarget)
              form.set('previous', String(previous))
              files.forEach((f) => form.append('photo', f))
              const message = await send(form)
              if (message) fail(message)
              else reset()
            }}
          >
            <select
              aria-label="售后包裹"
              name="seq"
              value={parcel.seq}
              onChange={(e) => pick(+e.target.value)}
            >
              {options.map((p) => (
                <option key={p.seq} value={p.seq}>
                  包裹 {p.seq} · 可申请 {p.left} {unit} · {p.waybill}
                </option>
              ))}
            </select>
            <div className={styles.kinds}>
              {kinds.map((k) => (
                <button type="button" key={k} aria-pressed={k === kind} onClick={() => choose(k)}>
                  {k}
                </button>
              ))}
            </div>
            <input name="kind" type="hidden" value={kind} />
            <input
              aria-label="售后数量"
              name="quantity"
              required
              type="number"
              min={1}
              max={parcel.left}
              step={1}
              inputMode="numeric"
              placeholder={'申请数量（' + unit + '）'}
            />
            <textarea
              aria-label="问题说明"
              name="reason"
              maxLength={500}
              rows={3}
              required
              placeholder="请描述商品或包装问题，以及您的处理诉求"
            />
            <button
              className={styles.addPhoto}
              type="button"
              disabled={busy || files.length >= 3}
              onClick={() => picker.current?.click()}
            >
              <Images />
              添加问题照片（选填） · {files.length}/3
            </button>
            <input
              ref={picker}
              hidden
              type="file"
              aria-label="上传问题照片"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={busy || files.length >= 3}
              onChange={(e) => {
                const next = files.concat(Array.from(e.target.files ?? []))
                e.target.value = ''
                if (
                  next.length > 3 ||
                  next.some(
                    (f) =>
                      f.size > photoLimit ||
                      !f.size ||
                      !['image/jpeg', 'image/png', 'image/webp'].includes(f.type),
                  )
                ) {
                  fail('请检查照片格式、大小和数量。')
                  return
                }
                attach(next)
                fail('')
              }}
            />
            <small>支持 JPG、PNG 或 WebP，每张不超过 6 MB。请遮挡面单上的个人信息。</small>
            {!!files.length && (
              <div className={styles.photos}>
                {files.map((f, i) => (
                  <div key={i}>
                    <Photo file={f} index={i} />
                    <button
                      type="button"
                      aria-label={'移除照片 ' + (i + 1)}
                      onClick={() => attach(files.filter((_, j) => i !== j))}
                    >
                      <X />
                      移除
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button className={styles.submit} disabled={busy}>
              提交{kind}申请
            </button>
          </form>
        )
      )}
      {error && <p role="alert">{error}</p>}
      {items.map((c) => (
        <RecordCard
          key={c.num}
          item={c}
          unit={unit}
          access={{ id: ticket.id, token: ticket.tracking, admin: false }}
        >
          {c.stage === '待寄回' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                fail(
                  await send({
                    num: c.num,
                    carrier: String(f.get('carrier')),
                    waybill: String(f.get('waybill')),
                  }),
                )
              }}
            >
              <Waybill label="寄回" />
              <button className={styles.submit} disabled={busy}>
                提交寄回单号
              </button>
            </form>
          )}
        </RecordCard>
      ))}
    </section>
  )
}

type Save = (data: Handling) => void
function Amount({ name, label }: { name: string; label: string }) {
  return (
    <label>
      {label}（元）
      <input
        type="number"
        name={name}
        min="0"
        max="10000000000"
        step="0.01"
        inputMode="decimal"
        placeholder="无费用请填 0"
        required
      />
    </label>
  )
}
function Handle({ c, stock, busy, save }: { c: Case; stock: number; busy: boolean; save: Save }) {
  const [choice, set] = useState<'通过' | '拒绝'>('通过')
  const [good, setGood] = useState('')
  const num = c.num
  const actions = ['待审核', '待寄回', '已寄回', '待发出']
  if (!actions.includes(c.stage)) return null
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (busy) return
        const form = new FormData(e.currentTarget)
        const value = (key: string) => String(form.get(key) ?? '').trim()
        const fen = (key: string) => Math.round(Number(value(key)) * 100)
        if (c.stage === '待审核') save({ num, action: choice, reply: value('reply') })
        else if (c.stage === '待发出')
          save({
            num,
            action: '售后发货',
            carrier: value('carrier'),
            waybill: value('waybill'),
            fromStock: Number(value('fromStock')),
            extra: fen('extra'),
          })
        else save({ num, action: '验收入库', good: Number(good), fee: fen('fee'), refund: fen('refund') })
      }}
    >
      {c.stage === '待审核' ? (
        <>
          <select aria-label="审核结果" value={choice} onChange={(e) => set(e.target.value as typeof choice)}>
            <option>通过</option>
            <option>拒绝</option>
          </select>
          <textarea
            required
            name="reply"
            rows={3}
            aria-label="审核意见"
            placeholder={
              choice === '拒绝'
                ? '请说明拒绝原因（客户可见）'
                : c.kind === '补发'
                  ? '请说明补发安排（客户可见）'
                  : '请填写寄回地址、收件人和寄回要求（客户可见）'
            }
            maxLength={500}
          />
          <button className={styles.submit} disabled={busy}>
            {choice}申请
          </button>
        </>
      ) : c.stage === '待发出' ? (
        <>
          <Waybill label="售后" />
          <label>
            领用本单合格退品（在库 {stock}）
            <input
              name="fromStock"
              type="number"
              min={0}
              max={Math.min(c.quantity, stock)}
              defaultValue="0"
              required
            />
          </label>
          <Amount name="extra" label="另备商品成本及运费" />
          <small>仅领用已确认可用的退品。其余商品另行备货，按实际支出填报。</small>
          <button className={styles.submit} disabled={busy}>
            确认{c.kind}发货 × {c.quantity}
          </button>
        </>
      ) : (
        <>
          <label>
            合格入库数量（退回 {c.quantity}）
            <input
              name="good"
              type="number"
              min={0}
              max={c.quantity}
              required
              value={good}
              onChange={(e) => setGood(e.target.value)}
            />
          </label>
          {good && +good <= c.quantity && +good >= 0 && (
            <small>报损 {c.quantity - Number(good)}，报损部分保留成本。</small>
          )}
          <Amount name="fee" label="退回运费及处理费" />
          {c.kind === '退货' && <Amount name="refund" label="退货抵减金额" />}
          <small>验收入库后自动调整应收和成本。线下退回款项后，请在收款与对账中登记退款。</small>
          <button className={styles.submit} disabled={busy}>
            确认验收入库
          </button>
        </>
      )}
    </form>
  )
}
export function ServiceDesk({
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
  return (
    <section className={styles.card}>
      <div className={styles.heading}>
        <PackageOpen />
        <h3>售后处理</h3>
        <strong>{order.services.length} 笔</strong>
      </div>
      {order.services.map((c) => (
        <RecordCard
          key={c.num}
          item={c}
          unit={order.work!.unit}
          access={{ id: order.id, token, admin: true }}
        >
          <Handle c={c} key={c.stage} stock={order.recovery ?? 0} busy={busy} save={save} />
        </RecordCard>
      ))}
    </section>
  )
}
