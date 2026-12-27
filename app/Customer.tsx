'use client'
import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, ChevronRight, RefreshCw, Trash2, Upload, Check } from 'lucide-react'
import { money } from '../lib/catalog'
import { type Ticket, type Progress, type Slot, slotNames, originalLimit } from '../lib/customer'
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
  const [ticket, set] = useState<Ticket>(initial ?? empty)
  const [order, show] = useState<Progress | null>(null)
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [notice, note] = useState('')
  const container = useRef<HTMLDivElement>(null)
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
  const savedHere = saved.some((s) => s.id === ticket.id)
  return (
    <div className="client" ref={container}>
      {order ? (
        <>
          <div className="buyerActions">
            <button
              disabled={busy}
              onClick={() => {
                show(null)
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
              <span>{order.state}</span>
            </h3>
            <p>
              {order.pack} · {order.quantity} {order.purchaseUnit}　预估 {money(order.total)}
            </p>
            <button
              onClick={() =>
                store(savedHere ? saved.filter((s) => s.id !== ticket.id) : [ticket, ...saved])
              }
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
              <small>请妥善保管，持有单号和查询码即可管理原稿。</small>
            </details>
          </section>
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
            输入提交后获得的采购单号和查询码，查看进度或交付印刷原稿。请勿在公用设备保存查询码。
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
