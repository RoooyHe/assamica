'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Check, ChevronRight, LoaderCircle, Sparkles, Undo2, X } from 'lucide-react'
import { active, money, type Catalog, type Draft, type Contact } from '../lib/catalog'
import { intentSchema, parseLocal } from '../lib/advisorIntent'
import {
  applyIntent,
  budget,
  describePlan,
  question,
  recommend,
  notes,
  type Selection,
  type Needs,
} from '../lib/advisor'
import type { View } from '../lib/scene'
import styles from './Advisor.module.css'

type Props = {
  initialNeeds?: Needs
  open: boolean
  online: boolean
  book: Catalog
  draft: Draft
  contact: Contact
  view: View
  stale: boolean
  close: () => void
  apply: (s: Selection) => void
}
type Turn = { message: string; reply: string; applied: boolean }
const examples = [
  '员工福利，300 盒，总预算 3 万元',
  '换成散茶，每盒 10 包，每包 5 克',
  '礼盒改成朱砂红，标题烫金',
]
export function AdvisorButton({ onClick }: { onClick: () => void }) {
  return (
    <button className={styles.trigger} onClick={onClick}>
      <Sparkles />
      AI 采购顾问
    </button>
  )
}

export default function Advisor({
  open,
  online,
  book,
  draft,
  contact,
  view,
  stale,
  close,
  apply,
  initialNeeds,
}: Props) {
  const [message, setMessage] = useState('')
  const [history, setHistory] = useState<Turn[]>(() =>
    initialNeeds
      ? [
          {
            message: initialNeeds.purpose + ' · ' + draft.quantity + ' 份',
            reply: '已载入导购方案。可以继续调整茶品和包装。',
            applied: true,
          },
        ]
      : [],
  )
  const [savedNeeds, setNeeds] = useState<Needs>(initialNeeds ?? {})
  const needs = useMemo(
    () => ({ ...savedNeeds, sample: contact.sample ?? savedNeeds.sample }),
    [savedNeeds, contact.sample],
  )
  const [compare, setCompare] = useState(false)
  const [working, setWorking] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [undo, setUndo] = useState<{ prev: Selection; next: Selection; edition: string } | null>(null)
  const latest = useRef<HTMLDivElement>(null)
  const previousDraft = useRef(draft)
  const request = useRef<AbortController | null>(null)
  const state = useMemo(() => ({ draft, needs, contact, view }), [draft, needs, contact, view])
  const plan = useMemo(() => describePlan(draft, book), [draft, book])
  const cap = budget(needs, draft.quantity)
  const hasBudget = Number.isFinite(cap)
  const showOptions = compare || cap < plan.total
  const { options, minimum } = useMemo(
    () => (open && showOptions && !stale ? recommend(state, book) : { options: [], minimum: undefined }),
    [open, showOptions, state, book, stale],
  )
  const ask = question(state)
  useEffect(() => {
    const old = previousDraft.current
    previousDraft.current = draft
    // Manual selections take precedence over constraints from previous messages.
    if (open || draft === old) return
    const next: Needs = {}
    if (old.quantity !== draft.quantity) next.quantity = draft.quantity
    if (old.form !== draft.form) next.form = draft.form
    if (old.lot !== draft.lot) {
      const lot = book.lots.find((l) => l.id === draft.lot)
      if (lot) Object.assign(next, { origin: lot.origin, year: lot.year, process: lot.process })
    }
    if (old.loose.sachet !== draft.loose.sachet) Object.assign(next, draft.loose.sachet)
    if (Object.keys(next).length) setNeeds((n) => ({ ...n, ...next }))
  }, [draft, book, open])
  useEffect(() => {
    const turn = latest.current,
      thread = turn?.parentElement
    if (open && turn && thread)
      thread.scrollTop += turn.getBoundingClientRect().top - thread.getBoundingClientRect().top - 12
  }, [history, open, working, compare])
  useEffect(() => {
    return () => {
      request.current?.abort()
    }
  }, [open, draft, contact, book, stale])
  function record(message: string, reply: string, applied = false) {
    setHistory((h) => [...h.slice(-15), { message, reply, applied }])
  }
  function commit(next: Selection, text: string, reply: string) {
    setUndo({ prev: state, next, edition: book.edition })
    setNeeds(next.needs)
    apply(next)
    record(text, reply, true)
  }
  function select(i: number, text = '采用方案 ' + (i + 1)) {
    const opt = options[i]
    if (!opt) throw Error('当前没有这套方案，请在推荐列表中选择。')
    commit(
      { ...state, draft: opt.draft, view: active(opt.draft).gift ? 'open' : 'inner' },
      text,
      '已切换到 ' + describePlan(opt.draft, book).label + '。',
    )
    setCompare(false)
  }
  async function send(text: string) {
    text = text.trim()
    if (!text || working || stale) return
    setMessage('')
    const controller = new AbortController()
    request.current = controller
    try {
      let intent = parseLocal(text, book, undefined, ask)
      if (online) {
        setWorking(true)
        try {
          const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/advisor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              message: text,
              question: ask,
              current: [plan.label, plan.finish, draft.quantity + plan.unit, notes(needs), contact.date].join(
                '，',
              ),
              options: options.map((o) => describePlan(o.draft, book).label + ' ' + money(o.total)),
            }),
          })
          if (!res.ok) throw Error()
          const result = intentSchema.parse(await res.json())
          if (Object.keys(result).length) intent = result
          setFallback(false)
        } catch {
          if (controller.signal.aborted) return
          setFallback(true)
        }
      }
      if (controller.signal.aborted) return
      if (intent.option) return select(intent.option - 1, text)
      const next = applyIntent(state, intent, book)
      const updated = describePlan(next.draft, book)
      const price = updated.total - plan.total
      const summary = updated.label + ' × ' + next.draft.quantity + updated.unit + '，' + money(updated.total)
      commit(
        next,
        text,
        summary + (price ? '（' + (price > 0 ? '+' : '−') + money(Math.abs(price)) + '）' : ''),
      )
      setCompare(!!(intent.recommend || intent.unit || intent.total))
    } catch (e) {
      record(text, e instanceof Error ? e.message : '请换个说法再试。')
    } finally {
      if (request.current === controller) setWorking(false)
    }
  }
  if (!open) return null
  const focusSummary = history.at(-1)?.applied && showOptions && !working
  return (
    <section className={styles.advisor} aria-label="AI 采购顾问">
      <div className={styles.top}>
        <Sparkles />
        <b>AI 采购顾问</b>
        <small>{online && !fallback ? '模型在线模式' : fallback ? '已回退本地规则' : '本地规则模式'}</small>
        <button aria-label="返回手动选配" title="返回手动选配" onClick={close}>
          <X />
        </button>
      </div>
      <div className={styles.thread} role="log">
        {!history.length && (
          <div className={styles.welcome}>
            <strong>想定制什么样的茶礼？</strong>
            <p>说说用途、数量和预算，或直接告诉我怎么改包装。预览和报价会同步更新。</p>
            {examples.map((t) => (
              <button key={t} disabled={working || stale} onClick={() => send(t)}>
                {t}
                <ChevronRight />
              </button>
            ))}
          </div>
        )}
        {history.map((h, i) => (
          <div
            ref={!focusSummary && i === history.length - 1 ? latest : undefined}
            key={i}
            className={styles.turn}
          >
            <p>{h.message}</p>
            <div>{h.reply}</div>
          </div>
        ))}
        {working && <p>正在整理需求…</p>}
        {!!history.length && !working && !stale && (
          <>
            <div ref={focusSummary ? latest : undefined} className={styles.summary}>
              <div>
                <b>当前方案</b>
                {undo &&
                  undo.edition === book.edition &&
                  undo.next.draft === draft &&
                  undo.next.contact === contact && (
                    <button
                      onClick={() => {
                        setNeeds(undo.prev.needs)
                        apply(undo.prev)
                        setUndo(null)
                        record('撤销', '已恢复上一步的方案和采购需求。')
                      }}
                    >
                      <Undo2 />
                      撤销
                    </button>
                  )}
              </div>
              <p>
                {plan.label} · {plan.id}
              </p>
              <p>
                {plan.finish} · {draft.quantity}
                {plan.unit} · {money(Math.round(plan.total / draft.quantity))}/{plan.unit}
              </p>
              {(notes(needs) || contact.date) && (
                <p>{[notes(needs), contact.date && contact.date + ' 到货'].filter(Boolean).join(' · ')}</p>
              )}
              {hasBudget && (
                <>
                  <b className={cap < plan.total ? styles.over : ''}>
                    {cap < plan.total ? '超出预算 ' : '预算剩余 '}
                    {money(Math.abs(cap - plan.total))}
                  </b>
                  <small> · 预算不写入采购单</small>
                </>
              )}
            </div>
            {!showOptions && hasBudget && (
              <button className={styles.compare} onClick={() => setCompare(true)}>
                查看预算内其他方案
                <ChevronRight />
              </button>
            )}
            {showOptions && !options.length && cap >= plan.total && (
              <p>当前配置符合预算，暂无其他满足条件的方案。</p>
            )}
            {options.length > 0 && (
              <div className={styles.options}>
                <b>{hasBudget ? '预算内可选方案' : '可选方案'} · 含制版，税运另议</b>
                {options.map(({ draft: d, total }, i) => {
                  const offer = describePlan(d, book)
                  return (
                    <button key={total} onClick={() => select(i)}>
                      <span>
                        方案 {i + 1}　{money(total)}
                        <small>
                          {money(Math.round(total / d.quantity))}/{offer.unit}
                        </small>
                      </span>
                      <span>
                        {offer.label} · {offer.id}
                      </span>
                      <ChevronRight />
                    </button>
                  )
                })}
              </div>
            )}
            {hasBudget && minimum !== undefined && minimum > cap && (
              <p className={styles.over}>
                按现有条件，已比较方案最低 {money(minimum)}，还差 {money(minimum - cap)}
                。可以调高预算或调整包装规格。
              </p>
            )}
          </>
        )}
      </div>
      <div className={styles.composer}>
        {stale ? (
          <p>目录有更新，请返回手动选配更新后再试。</p>
        ) : history.length ? (
          <p className={styles.ask} aria-live="polite">
            <Check />
            {ask}
          </p>
        ) : (
          <small>
            {online
              ? '需求文字与规格会发送给配置的模型，请勿填写联系方式。'
              : '可说“打开礼盒”或“每盒不超过 100 元”。'}
          </small>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send(message)
          }}
        >
          <textarea
            aria-label="采购需求"
            placeholder="输入需求或修改指令…"
            rows={2}
            value={message}
            maxLength={500}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(message)
              }
            }}
          />
          <button disabled={working || !message.trim() || stale} aria-label="发送需求">
            {working ? <LoaderCircle /> : <ArrowUp />}
          </button>
        </form>
      </div>
    </section>
  )
}
