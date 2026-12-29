'use client'
import { useEffect, useRef, useState } from 'react'
import { Truck, ChevronRight, X, CalendarClock } from 'lucide-react'
import { money, type Config, type Contact } from '../lib/catalog'
import { budget, type Needs } from '../lib/advisor'
import { compact, verdict, type Delivery, type Change } from '../lib/supply'
import styles from './Delivery.module.css'

export function useDelivery(
  config: Config | undefined,
  contact: Pick<Contact, 'date' | 'sample' | 'inquiry'>,
  edition: string,
  enabled = true,
) {
  const body =
    enabled && config
      ? JSON.stringify({ config: compact(config), date: contact.date, sample: !!contact.sample,
          reviewDate: contact.inquiry?.reviewDate, edition })
      : ''
  const [result, setResult] = useState<{ body: string; data?: Delivery; error?: string }>()
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!body) return
    let request: AbortController | undefined
    async function load() {
      request?.abort()
      const controller = (request = new AbortController())
      try {
        const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/delivery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          cache: 'no-store',
        })
        const data = await res.json()
        if (!controller.signal.aborted)
          setResult(res.ok ? { body, data } : { body, error: data.error || '测算失败' })
      } catch {
        if (!controller.signal.aborted) setResult({ body, error: '暂时无法测算，请重试。' })
      }
    }
    const timer = setTimeout(load, 180)
    const interval = setInterval(() => {
      if (!document.hidden) load()
    }, 60000)
    window.addEventListener('focus', load)
    return () => {
      request?.abort()
      clearTimeout(timer)
      clearInterval(interval)
      window.removeEventListener('focus', load)
    }
  }, [body, nonce])
  const current = result?.body === body ? result : undefined
  return {
    data: current?.data,
    error: current?.error,
    retry: () => {
      setResult(undefined)
      setNonce((n) => n + 1)
    },
  }
}
type Props = {
  status: ReturnType<typeof useDelivery>
  timing: string
  contact: Contact
  needs?: Needs
  total: number
  disabled: boolean
  onDate: (v: string) => void
  onSample: (v: boolean) => void
  onApply: (p: Change) => void
}
export default function DeliveryCheck({
  status,
  timing,
  contact,
  needs,
  total,
  disabled,
  onDate,
  onSample,
  onApply,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { data: s, error, retry } = status
  const { date, sample } = contact
  const risk = !!s && (s.late > 0 || s.issues.length > 0)
  const short = s?.eta?.slice(5).replace('-', '/')
  const label = s ? (s.demo ? '示例 · ' : '') + (date || !short ? verdict(s, date) : short + ' 预计到货') : ''
  return (
    <>
      <button
        className={styles.strip}
        disabled={disabled}
        data-risk={risk}
        onClick={() => {
          dialog.current?.showModal()
          dialog.current?.scrollTo(0, 0)
        }}
      >
        <Truck />
        <span aria-live="polite">
          {disabled ? '交期待核算' : error ? '交期测算失败' : s ? label : '正在测算交期…'}
        </span>
        <b>{risk && s?.alternatives.length ? '查看替代方案' : date ? '交期详情' : '设置交期'}</b>
        <ChevronRight />
      </button>
      <dialog ref={dialog} aria-label="供货与交期" className={styles.sheet}>
        <div className="dialogTitle">
          <h2>供货与交期</h2>
          <button aria-label="关闭交期" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <div className={styles.controls}>
          <label>
            期望到货日
            <input type="date" value={date} onChange={(e) => onDate(e.target.value)} />
          </label>
          <label>
            <input type="checkbox" checked={!!sample} onChange={(e) => onSample(e.target.checked)} />
            先打样
          </label>
        </div>
        {timing ? (
          <p role="alert" className={styles.report} data-risk="true">{timing}</p>
        ) : error ? (
          <div className={styles.row}>
            {error}
            <button onClick={retry}>重新测算</button>
          </div>
        ) : !s ? (
          <p>正在核对原料、包装和产能…</p>
        ) : (
          <>
            <div className={styles.report} data-risk={risk} aria-live="polite">
              <div>
                <CalendarClock />
                <strong>{verdict(s, date)}</strong>
                {s.demo && <small>示例数据</small>}
              </div>
              {s.eta ? (
                <>
                  <b>
                    {s.eta} 到货 · 共 {s.days} 天
                  </b>
                  <p>原料与包装库存充足，{sample ? '已计入打样' : '未计入打样'}。</p>
                </>
              ) : (
                <>
                  {s.issues.map((issue) => (
                    <p key={issue}>{issue}</p>
                  ))}
                  <p>请联系厂家确认供货后再安排到货日。</p>
                </>
              )}
            </div>
            {s.eta && (
              <div className={styles.timeline}>
                {s.stages.map((x) => (
                  <span key={x.name}>
                    {x.name} <b>{x.days} 天</b>
                  </span>
                ))}
              </div>
            )}
            {risk && (
              <div className={styles.options}>
                <h3>替代方案</h3>
                {!s.alternatives.length && (
                  <p>暂未找到合适的替代方案。可以调整期望到货日，或保留原方案向厂家询价。</p>
                )}
                {s.alternatives.map((a) => {
                  const cap = budget(needs ?? {}, a.quantity)
                  const delta = a.total - total
                  const saved = s.days && s.eta ? (Date.parse(s.eta) - Date.parse(a.eta)) / 86400000 : 0
                  return (
                    <div className={styles.row} key={a.label}>
                      <div>
                        <strong>{a.label}</strong>
                        <p>
                          {a.eta} 到货{a.late ? ' · 仍晚 ' + a.late + ' 天' : date ? ' · 可按期' : ''}
                          {saved ? ' · 提前 ' + saved + ' 天' : ''}
                        </p>
                        <p>
                          {money(a.total)}
                          {delta
                            ? '（' + (delta > 0 ? '+' : '−') + money(Math.abs(delta)) + '）'
                            : ' · 价格不变'}
                          {a.total > cap && <em>超预算</em>}
                        </p>
                        {a.change.quantity && <p>仅核算调整后的数量</p>}
                      </div>
                      <button
                        onClick={() => {
                          onApply(a.change)
                          dialog.current?.close()
                        }}
                      >
                        采用
                      </button>
                    </div>
                  )
                })}
                {s.late > 0 && s.eta && (
                  <button className={styles.extend} onClick={() => onDate(s.eta!)}>
                    保留当前选配，交期改为 {s.eta}
                  </button>
                )}
              </div>
            )}
            <p className={styles.note}>
              按北京时间 {s.start}{' '}
              确认订单，按产线每日剩余产能和自然日估算。运输使用厂家统一时长。询价不锁库存，实际交期以厂家确认为准。
            </p>
          </>
        )}
        <button className="primary" onClick={() => dialog.current?.close()}>
          返回选配
        </button>
      </dialog>
    </>
  )
}
