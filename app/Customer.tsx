'use client'
import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, ChevronRight, RefreshCw, Trash2, Upload, Check } from 'lucide-react'
import { money } from '../lib/catalog'
import InquirySheet from './InquirySheet'
import { DeliveryProgress } from './Shipping'
import { BuyerService } from './Service'
import { BuyerBilling } from './Billing'
import Invoices from './Invoices'
import { type Ticket, type Progress, type Slot, slotNames, originalLimit } from '../lib/customer'
import TastingPanel from './TastingPanel'
const cache = 'assamica:orders:1'
const time = (n: number) =>
  new Date(n).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    year: 'numeric',
    hour12: false,
  })
const empty = { id: '', tracking: '' }
type MemberSelf = { contact: { name: string; address: string; deliveryPreference: string; companyName: string; companyVerified: boolean }; memberships: { id: string; role: string; status: string; benefits: string[]; quota: number; usedQuota: number }[]; rules: { role: string; benefits: string[]; quota: number; validityDays: number }[] }
function previous(): Ticket[] {
  try {
    const data = JSON.parse(localStorage.getItem(cache) || '[]')
    return data.filter((x: Ticket) => typeof x?.id === 'string' && typeof x.tracking === 'string')
  } catch {
    return []
  }
}
export default function Customer({ initial }: { initial: Ticket | null }) {
  const [saved, setSaved] = useState<Ticket[]>(previous)
  const [accountOrders, setAccountOrders] = useState<Ticket[]>([])
  const [ticket, set] = useState<Ticket>(initial ?? empty)
  const [order, show] = useState<Progress | null>(null)
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [notice, note] = useState('')
  const container = useRef<HTMLDivElement>(null)
  const [offline, setOffline] = useState(false)
  const [receiptMessage, setReceiptMessage] = useState('')
  const [repeatMessage, setRepeatMessage] = useState('')
  const [tasteBusy, setTasteBusy] = useState(false)
  const [memberSelf, setMemberSelf] = useState<MemberSelf | null>(null), [memberAddress, setMemberAddress] = useState(''), [memberDelivery, setMemberDelivery] = useState(''), [memberBusy, setMemberBusy] = useState(false), [memberMessage, setMemberMessage] = useState('')
  async function taste(action: unknown) {
    if (tasteBusy) return
    setTasteBusy(true)
    try {
      const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/tasting', {
        method: 'POST', headers: { Authorization: 'Bearer ' + ticket.tracking, 'X-Order': ticket.id, 'Content-Type': 'application/json' },
        body: JSON.stringify(action), signal: AbortSignal.timeout(20000),
      })
      const data = await res.json()
      if (!res.ok) return fail(data.error || '品鉴操作未完成。')
      show(data)
    } catch { fail('网络异常，请稍后重试。') } finally { setTasteBusy(false) }
  }
  async function service(
    body: FormData | { num: number; carrier: string; waybill: string },
    mode: 'billing' | 'service' | 'invoice' = 'service',
  ) {
    if (busy) return '正在处理，请稍候。'
    wait(true)
    setReceiptMessage('')
    try {
      const form = body instanceof FormData
      const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/customer?' + mode + '=1', {
        method: form ? 'POST' : 'PATCH',
        headers: {
          Authorization: 'Bearer ' + ticket.tracking,
          'X-Order': ticket.id,
          ...(form ? {} : { 'Content-Type': 'application/json' }),
        },
        body: form ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      })
      const result = await res.json()
      if (!res.ok) return result.error || '请刷新核对订单状态。'
      show(result)
      setOffline(false)
      return ''
    } catch {
      return '网络异常，请刷新核对订单状态。'
    } finally {
      wait(false)
    }
  }
  async function receive(seq: number) {
    if (busy) return false
    wait(true)
    setReceiptMessage('')
    try {
      const result = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/customer', {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer ' + ticket.tracking,
          'X-Order': ticket.id,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ seq }),
        signal: AbortSignal.timeout(12000),
      })
      const data = await result.json()
      if (!result.ok) {
        setReceiptMessage(data.error || '确认失败，请刷新核对。')
        return false
      }
      show(data)
      setOffline(false)
      setReceiptMessage('已确认收到包裹 ' + seq + '。')
      return true
    } catch {
      setReceiptMessage('网络异常，请刷新核对收货状态。')
      return false
    } finally {
      wait(false)
    }
  }
  async function repeat(mode: 'as-is' | 'refresh' | 'new-flavor' = 'as-is') {
    if (!order?.id || busy) return
    wait(true); setRepeatMessage('')
    try {
      const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/orders/repeat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceOrderId: order.id, mode }), signal: AbortSignal.timeout(15000),
      })
      const data = await response.json()
      if (!response.ok) { setRepeatMessage(data.error || '复购草稿未创建。'); return }
      sessionStorage.setItem('assamica:repeat-draft', JSON.stringify(data))
      setRepeatMessage('已创建关联原单的复购草稿。正在打开选配器，价格和交期会按最新目录重新核对。')
      window.setTimeout(() => { location.hash = 'studio' }, 350)
    } catch { setRepeatMessage('网络异常，请稍后重试。') } finally { wait(false) }
  }
  async function loadMembership() {
    try {
      const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/membership', { cache: 'no-store' })
      if (!response.ok) return
      const data = await response.json()
      if (data.membership) {
        setMemberSelf(data.membership); setMemberAddress(data.membership.contact.address || ''); setMemberDelivery(data.membership.contact.deliveryPreference || '')
      }
    } catch {}
  }
  async function membershipAction(action: string, role?: string) {
    if (memberBusy) return
    setMemberBusy(true); setMemberMessage('')
    try {
      const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/membership', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, role, acceptedRules: true, address: memberAddress, deliveryPreference: memberDelivery }) })
      const data = await response.json()
      if (!response.ok) { setMemberMessage(data.error || '会员操作未完成。'); return }
      setMemberMessage(action === 'exit' ? '已退出该会员身份。' : action === 'join' ? '会员申请已保存。' : '资料已更新。')
      await loadMembership()
    } catch { setMemberMessage('网络异常，请稍后重试。') } finally { setMemberBusy(false) }
  }
  function store(next: Ticket[]) {
    try {
      localStorage.setItem(cache, JSON.stringify(next))
      setSaved(next)
      fail('')
    } catch {
      fail('此浏览器无法保存，请自行保管查询码。')
    }
  }
  async function load(key: Ticket, slot?: Slot, file?: File) {
    if (busy) return
    const id = key.id.trim().toUpperCase(),
      tracking = key.tracking.trim().toLowerCase()
    if (!/^AS-[0-9A-F]{8}-[0-9A-F]{4}$/.test(id) || !/^[0-9a-f]{32}$/.test(tracking)) {
      fail('请完整填写单号和 32 位查询码。')
      return
    }
    fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/orders/claim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, tracking }),
    }).catch(() => {})
    const existing = order?.originals.find((f) => f.slot === slot)
    if (file && (!file.size || file.size > originalLimit)) {
      fail('图片不能为空，且不能超过 12 MB。')
      return
    }
    if (
      file &&
      existing &&
      !confirm(
        '确认覆盖' + slotNames[existing.slot] + '第 ' + existing.version + ' 版原稿？旧文件将不再保留。',
      )
    )
      return
    fail('')
    note('')
    wait(true)
    try {
      const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/customer', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + tracking,
          'X-Order': id,
          ...(slot ? { 'X-Slot': slot, 'X-Version': String(existing?.version ?? 0) } : {}),
        },
        body: file,
      })
      const data = await res.json()
      if (!res.ok) {
        fail(data.error || '操作失败，请重试。')
        return
      }
      set({ id, tracking })
      setOffline(false)
      show(data)
      if (file) note('原稿已保存，厂家可下载最新版本。')
      else container.current?.closest('dialog')?.scrollTo(0, 0)
    } catch {
      fail('连接失败，请刷新核对。')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (initial) void load(initial)
  }, [])
  useEffect(() => { void loadMembership() }, [])
  useEffect(() => {
    let cancelled = false
    fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/orders', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!cancelled && Array.isArray(data?.orders)) setAccountOrders(data.orders.map((item: { ticket?: Ticket }) => item.ticket).filter((item: Ticket | undefined): item is Ticket => !!item))
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  // Silent refresh never moves the scroll position or races an upload/ticket switch.
  useEffect(() => {
    if (!order?.id || busy) return
    let running: AbortController | undefined
    async function poll() {
      if (document.hidden || running) return
      const request = (running = new AbortController())
      try {
        const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/customer', {
          method: 'POST',
          cache: 'no-store',
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
          headers: { Authorization: 'Bearer ' + ticket.tracking, 'X-Order': ticket.id },
        })
        if (!response.ok) throw Error()
        const latest = await response.json()
        if (!request.signal.aborted) {
          show(latest)
          setOffline(false)
        }
      } catch {
        if (!request.signal.aborted) setOffline(true)
      } finally {
        running = undefined
      }
    }
    const timer = setInterval(poll, 3000)
    document.addEventListener('visibilitychange', poll)
    return () => {
      clearInterval(timer)
      running?.abort()
      document.removeEventListener('visibilitychange', poll)
    }
  }, [busy, order?.id, ticket.id, ticket.tracking])
  const savedHere = saved.some((s) => s.id === ticket.id)
  return (
    <div className="client" ref={container}>
      {memberSelf && <section className="buyerMembership" aria-label="会员与客户资料"><h3>我的客户资料与会员</h3><p>{memberSelf.contact.companyName} · {memberSelf.contact.name}　{memberSelf.memberships.length ? memberSelf.memberships.map((item) => `${item.role === 'enterprise' ? '企业会员' : '茶友会员'} ${item.status === 'active' ? '已生效' : item.status === 'pending' ? '待核验' : item.status === 'exited' ? '已退出' : item.status}`).join(' · ') : '询价客户，尚未加入会员'}</p><label>收货地址<input value={memberAddress} maxLength={160} onChange={(e) => setMemberAddress(e.target.value)} placeholder="用于样品或节日礼盒寄送" /></label><label>偏好寄送方式<select value={memberDelivery} onChange={(e) => setMemberDelivery(e.target.value)}><option value="">请选择</option><option value="快递">快递</option><option value="到店自取">到店自取</option><option value="展会领取">展会领取</option></select></label><div className="btns"><button disabled={memberBusy || !memberAddress} onClick={() => void membershipAction('update-profile')}>保存客户资料</button><button disabled={memberBusy} onClick={() => void membershipAction('join', 'tea')}>加入茶友会员</button><button disabled={memberBusy} onClick={() => void membershipAction('join', 'enterprise')}>申请企业会员</button>{memberSelf.memberships.filter((item) => item.status === 'active').map((item) => <button key={item.id} disabled={memberBusy} onClick={() => void membershipAction('exit', item.role)}>退出{item.role === 'enterprise' ? '企业' : '茶友'}会员</button>)}</div>{memberSelf.memberships.map((item) => <small key={item.id}>{item.role === 'enterprise' ? '企业会员' : '茶友会员'}权益：{item.benefits.join('、') || '待配置'} · 名额 {item.usedQuota}/{item.quota}</small>)}{memberMessage && <p role="status">{memberMessage}</p>}</section>}
      {order ? (
        <>
          <div className="buyerActions">
            <button
              disabled={busy}
              onClick={() => {
                show(null)
                setReceiptMessage('')
                set(empty)
                note('')
                fail('')
              }}
            >
              <ArrowLeft />
              订单列表
            </button>
            <button disabled={busy} onClick={() => load(ticket)}>
              <RefreshCw />
              刷新
            </button>
          </div>
          <section className="buyerCard">
            <small>
              {order.demo ? '演示单' : '采购单'}　{order.id}
            </small>
            <h3>
              {order.title}
              <span>{order.state === '已关闭' ? order.state : (order.shipping?.status ?? order.state)}</span>
            </h3>
            <p>
              {order.pack} · {order.quantity} {order.purchaseUnit}　
              {order.inquiryMode === '开发新茶款' ? '研发待询价' : '预估 ' + money(order.total)}
              <br />
              {[order.inquiryMode, order.sampleKind, order.reviewDate && order.reviewDate + ' 看样',
                order.arrival && order.arrival + ' 期望到货'].filter(Boolean).join(' · ')}
            </p>
            {!['已完工', '已关闭', '已取消'].includes(order.state) && (
              <p>厂家供货 · {order.supplyStatus || '待核实'}　承诺到货日 · {order.promised || '待确认'}</p>
            )}
            {order.sheet && <InquirySheet id={order.id} sheet={order.sheet} />}
            <TastingPanel order={order} busy={tasteBusy} act={taste} />
            {order.work && (
              <div className="buyerProduction" aria-live="polite">
                <b>生产进度 · {Math.floor((order.work.completed * 100) / order.quantity)}%</b>
                <progress aria-label="生产进度" value={order.work.completed} max={order.quantity} />
                <span>
                  已完工 {order.work.completed} / {order.quantity} {order.purchaseUnit}
                </span>
                {order.state === '生产中' && (
                  <span>
                    {' '}
                    · 在制 {order.work.issued - order.work.completed} {order.purchaseUnit}
                  </span>
                )}
              </div>
            )}
            <small role="status">{offline ? '自动刷新暂时中断，正在重试…' : '订单进度每 3 秒自动刷新'}</small>
            {order.inquiryMode !== '开发新茶款' && ['已取消', '已关闭'].indexOf(order.state) < 0 && (
              <div className="buyerRepeat">
                <strong>再次定制</strong>
                <small>沿用上次设计，按最新目录重新核价，不会覆盖历史订单。</small>
                <div><button disabled={busy} onClick={() => repeat('as-is')}>原样复购</button><button disabled={busy} onClick={() => repeat('refresh')}>节日焕新</button><button disabled={busy} onClick={() => repeat('new-flavor')}>开发新口味</button></div>
              </div>
            )}
            {repeatMessage && <p role="status">{repeatMessage}</p>}
            {order.production && order.shipping?.status !== '已收货' && (
              <p>
                {order.production.demo && '示例 · '}生产排期 {order.production.first}
                {order.production.last !== order.production.first && ' 至 ' + order.production.last}
                <br />
                预计 {order.production.eta} 到货
              </p>
            )}
            <button
              onClick={() => store(savedHere ? saved.filter((s) => s.id !== ticket.id) : [ticket, ...saved])}
            >
              {savedHere ? (
                <>
                  <Check />
                  已记住 · 从本机移除
                </>
              ) : (
                '在本机记住单号和查询码'
              )}
            </button>
            <details>
              <summary>查看查询码</summary>
              <input
                value={ticket.tracking}
                readOnly
                aria-label="本单查询码"
                onFocus={(e) => e.target.select()}
              />
              <small>请妥善保管，持有单号和查询码即可查看凭证和发票、管理原稿、确认收货及办理售后。</small>
            </details>
          </section>
          {order.billing && (
            <BuyerBilling
              key={order.id + '-billing'}
              data={order.billing}
              ticket={ticket}
              busy={busy}
              send={(form) => service(form, 'billing')}
            />
          )}
          {order.invoices && (
            <Invoices
              key={order.id + '-invoice'}
              book={order.invoices}
              access={{ id: order.id, admin: false, token: ticket.tracking }}
              busy={busy}
              save={(form) => service(form, 'invoice')}
            />
          )}
          {receiptMessage && <p role="status">{receiptMessage}</p>}
          {order.shipping && (order.state !== '已关闭' || order.shipping.shipped > 0) && (
            <DeliveryProgress data={order.shipping} unit={order.purchaseUnit} busy={busy} receive={receive} />
          )}
          {!!order.shipping?.received && (
            <BuyerService key={order.id} order={order} ticket={ticket} busy={busy} send={service} />
          )}
          <h3>订单进度</h3>
          <div className="buyerEvents">
            {order.events.map((e, i) => (
              <div key={i}>
                <b>{e.label}</b>
                <small>{time(e.at)}</small>
              </div>
            ))}
          </div>
          <h3>印刷原稿</h3>
          <p className="muted">
            {order.editable
              ? '每面一份 PNG 或 JPEG，最大 12 MB、4800 万像素。原文件含元数据会交给厂家，不改变校样。请先去除敏感信息。'
              : '当前状态已锁定原稿。'}
          </p>
          {order.slots.map((slot) => {
            const f = order.originals.find((o) => o.slot === slot)
            return (
              <div className="fileRow" key={slot}>
                <div>
                  {slotNames[slot]}
                  <small>
                    {f
                      ? 'v' + f.version + ' · ' + f.width + ' × ' + f.height + ' · ' + f.ext.toUpperCase()
                      : '未上传'}
                  </small>
                </div>
                {order.editable && (
                  <FileButton
                    slot={slot}
                    replace={!!f}
                    disabled={busy}
                    send={(file) => load(ticket, slot, file)}
                  />
                )}
              </div>
            )
          })}
        </>
      ) : (
        <>
          <p className="muted">
            输入采购单号和查询码，可查进度、交付原稿、确认收货或申请售后。请勿在公用设备保存查询码。
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              load(ticket)
            }}
          >
            <label>
              采购单号
              <input
                autoComplete="off"
                placeholder="AS-XXXXXXXX-XXXX"
                value={ticket.id}
                onChange={(e) => set({ ...ticket, id: e.target.value })}
              />
            </label>
            <label>
              查询码
              <input
                type="password"
                autoComplete="off"
                placeholder="32 位查询码"
                value={ticket.tracking}
                onChange={(e) => set({ ...ticket, tracking: e.target.value })}
              />
            </label>
            <button disabled={busy} className="primary">
              查询订单
            </button>
          </form>
          {!!accountOrders.length && <>
            <h3>账号中的订单</h3>
            {accountOrders.map((item) => (
              <div className="buyerActions" key={'account-' + item.id}>
                <button disabled={busy} onClick={() => load(item)}>
                  {item.id}
                  <ChevronRight />
                </button>
              </div>
            ))}
          </>}
          <h3>本机记住的订单</h3>
          {!saved.length && <p className="muted">暂无订单。查询后可选择记住本单。</p>}
          {saved.map((s) => (
            <div className="buyerActions" key={s.id}>
              <button disabled={busy} onClick={() => load(s)}>
                {s.id}
                <ChevronRight />
              </button>
              <button
                aria-label="从本机移除"
                disabled={busy}
                onClick={() => store(saved.filter((t) => t.id !== s.id))}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </>
      )}
      {busy && <p role="status">正在处理…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
function FileButton({
  slot,
  replace,
  disabled,
  send,
}: {
  slot: Slot
  replace: boolean
  disabled: boolean
  send: (f: File) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        hidden
        type="file"
        aria-label={slotNames[slot] + '原稿'}
        accept="image/png,image/jpeg"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) send(f)
        }}
      />
      <button disabled={disabled} onClick={() => input.current?.click()}>
        <Upload />
        {replace ? '替换' : '上传'}
      </button>
    </>
  )
}
