'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Check, ChevronRight, LoaderCircle, Sparkles, Undo2, X } from 'lucide-react'
import {
  active,
  money,
  printLot,
  quote,
  type Art,
  type Catalog,
  type Draft,
  type Contact,
} from '../lib/catalog'
import { intentSchema, parseLocal, mergeDesign, type Intent } from '../lib/advisorIntent'
import { specQuestion, timingIssue } from '../lib/inquiry'
import type { Layer } from '../lib/placement'
import ArtEditor from './ArtEditor'
import {
  applyIntent,
  budget,
  describePlan,
  designFeedback,
  question,
  recommend,
  syncInquiry,
  notes,
  type Selection,
  type Needs,
} from '../lib/advisor'
import type { View } from '../lib/scene'
import styles from './Advisor.module.css'

type Props = {
  savedNeeds?: Needs
  open: boolean
  online: boolean
  book: Catalog
  draft: Draft
  contact: Contact
  view: View
  focusSecond: boolean
  stale: boolean
  close: () => void
  apply: (s: Selection) => void
}
type Turn = { message: string; reply: string; applied: boolean }
const examples = [
  '这款普洱茶能做500盒自有品牌伴手礼吗？希望9月10日到昆明。',
  '开发新茶款，200 盒，先寄茶样',
  '员工福利，300 盒，总预算 3 万元',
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
  focusSecond,
  stale,
  close,
  apply,
  savedNeeds,
}: Props) {
  const [message, setMessage] = useState('')
  const [history, setHistory] = useState<Turn[]>(() =>
    savedNeeds?.purpose
      ? [
          {
            message: savedNeeds.purpose + ' · ' + draft.quantity + ' 份',
            reply: '已载入导购方案。可以继续调整茶品和包装。',
            applied: true,
          },
        ]
      : [],
  )
  const needs = useMemo(
    () => ({ ...savedNeeds, ...contact.inquiry, sample: contact.sample ?? savedNeeds?.sample }),
    [savedNeeds, contact],
  )
  const [compare, setCompare] = useState(false)
  const [working, setWorking] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [undo, setUndo] = useState<{ prev: Selection; next: Selection; edition: string } | null>(null)
  const latest = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  const state = useMemo(
    () => ({ draft, needs, contact, view, focusSecond }),
    [draft, needs, contact, view, focusSecond],
  )
  const focus = useRef<{ layer: Layer; surface?: Intent['surface'] } | null>(null)
  const tools = useRef<HTMLDetailsElement>(null)
  const plan = useMemo(() => describePlan(draft, book), [draft, book])
  const cap = budget(needs, draft.quantity)
  const config = active(draft)
  const pending = specQuestion(config, contact.inquiry)
  const research = needs.mode === '开发新茶款'
  const hasBudget = !pending && !research && Number.isFinite(cap)
  const showOptions = !pending && !research && (compare || cap < plan.total)
  const { options, minimum } = useMemo(
    () => (open && showOptions && !stale ? recommend(state, book) : { options: [], minimum: undefined }),
    [open, showOptions, state, book, stale],
  )
  const ask = question(state)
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
  useEffect(() => {
    if (!open) focus.current = null
  }, [open])
  function record(message: string, reply: string, applied = false) {
    setHistory((h) => [...h.slice(-15), { message, reply, applied }])
  }
  function commit(next: Selection, text: string, reply: string) {
    focus.current = null
    if (tools.current) tools.current.open = false
    setUndo({ prev: state, next, edition: book.edition })
    apply(next)
    record(text, reply, true)
  }
  function editArt(key: 'inner' | 'secondArt' | 'box', label: string, part: Partial<Art>, layer: Layer) {
    const pack = draft[draft.form]
    const updated = { ...pack, [key]: { ...pack[key], ...part } }
    commit(
      {
        ...state,
        draft: { ...draft, [draft.form]: updated },
        view: key === 'box' ? 'box' : 'inner',
        focusSecond: key === 'secondArt',
      },
      '编辑' + label,
      '已应用' + label + '设计，可以继续调整标题、落款或 Logo。',
    )
    focus.current = {
      surface: key === 'secondArt' ? 'second' : key === 'inner' && config.secondArt ? 'first' : key,
      layer,
    }
  }
  function select(i: number, text = '采用方案 ' + (i + 1)) {
    const opt = options[i]
    if (!opt) throw Error('当前没有这套方案，请在推荐列表中选择。')
    const c = active(opt.draft)
    const next = { ...needs, form: c.form, ...c.sachet, quantity: c.quantity }
    commit(
      { ...state, draft: opt.draft, needs: next, contact: syncInquiry(contact, needs, next), view: c.gift ? 'open' : 'inner' },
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
      const last = focus.current
      let intent = parseLocal(text, book, undefined, ask, last?.layer)
      if (online && !intent.newInquiry) {
        setWorking(true)
        try {
          const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/advisor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              message: text,
              question: ask,
              current: [
                pending ? '规格待补充' : plan.label,
                plan.finish,
                needs.quantity && needs.quantity + ' 份',
                notes(needs),
                needs.mode, needs.scope, needs.sampleKind, needs.reviewDate,
                contact.date,
                last && '上次编辑 ' + (last.surface ?? 'both') + ' ' + last.layer,
              ]
                .filter(Boolean)
                .join('，'),
              options: options.map((o) => describePlan(o.draft, book).label + ' ' + money(o.total)),
            }),
          })
          if (!res.ok) throw Error()
          const result = intentSchema.parse(await res.json())
          if (Object.keys(result).length) intent = mergeDesign(intent, result)
          setFallback(false)
        } catch {
          if (controller.signal.aborted) return
          setFallback(true)
        }
      }
      if (controller.signal.aborted) return
      if (intent.option) return select(intent.option - 1, text)
      if (
        !intent.newInquiry && last?.surface &&
        !intent.surface &&
        (intent.layout || intent.title || intent.sign !== undefined || intent.font || intent.signFont)
      )
        intent.surface = last.surface
      const next = applyIntent(state, intent, book, undefined, text)
      const updated = describePlan(next.draft, book)
      const price = updated.total - plan.total
      const summary = updated.label + ' × ' + next.draft.quantity + updated.unit + '，' + money(updated.total)
      const feedback = designFeedback(next.draft, intent)
      const incomplete = specQuestion(active(next.draft), next.contact.inquiry)
      const estimate = incomplete ? '已记录，规格确认后计算用量和费用。'
        : next.needs.mode === '开发新茶款' ? '已记录研发询价，参考茶品仅用于预览，报价与交期待厂家评估。'
        : summary + (price && !pending && !intent.newInquiry ? '（' + (price > 0 ? '+' : '−') + money(Math.abs(price)) + '）' : '')
      if (intent.newInquiry) setHistory([])
      commit(next, text, feedback || estimate)
      if (feedback) {
        const layer =
          intent.layout?.logo || intent.logo
            ? 'logo'
            : intent.layout?.sign ||
                intent.layout?.signHorizontal !== undefined ||
                intent.sign !== undefined ||
                intent.signFont
              ? 'sign'
              : 'title'
        focus.current = { layer, surface: intent.surface }
      }
      setCompare(!!(intent.recommend || intent.unit || intent.total))
    } catch (e) {
      record(text, e instanceof Error ? e.message : '请换个说法再试。')
    } finally {
      if (request.current === controller) setWorking(false)
    }
  }
  if (!open) return null
  const { lot, second, units, pack } = quote(config, book)
  const innerLabel = config.secondArt ? '第一饼棉纸' : config.form === 'cake' ? '棉纸' : '独立袋'
  const focusSummary = history.at(-1)?.applied && showOptions && !working
  return (
    <section className={styles.advisor} aria-label="AI 采购顾问">
      <div className={styles.top}>
        <Sparkles />
        <b>AI 采购顾问</b>
        <small>{online && !fallback ? '模型在线模式' : fallback ? '已回退本地规则' : '本地规则模式'}</small>
        <button className={styles.restart} disabled={working || stale} onClick={() => send('新建询价')}>新建询价</button>
        <button aria-label="返回手动选配" title="返回手动选配" onClick={close}>
          <X />
        </button>
      </div>
      <div className={styles.thread} role="log">
        {!history.length && (
          <div className={styles.welcome}>
            <strong>想定制什么样的茶礼？</strong>
            <p>可以沿用现有茶款换包装，也可以咨询新茶研发。告诉我用途和数量，预算选填。</p>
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
                <b>{pending ? '待补充规格' : research ? '新茶研发询价' : '当前询价'}</b>
                {undo &&
                  undo.edition === book.edition &&
                  undo.next.draft === draft &&
                  undo.next.contact === contact && (
                    <button
                      onClick={() => {
                        focus.current = null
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
              {pending ? (
                <p>{needs.quantity && '已确认数量 ' + needs.quantity + ' 份 · '}
                  {needs.perBox && '每盒 ' + needs.perBox + ' 袋 · '}
                  {needs.grams && '每袋 ' + needs.grams + ' 克 · '}
                  净茶需求待核算，3D 仅供预览</p>
              ) : (
                <>
                  <p>{research && '参考 · '}{plan.label} · {plan.id}</p>
                  <p>{draft.quantity}{plan.unit} · 共 {units}{config.sachet ? '袋' : pack.unit} · 净茶 {units * pack.grams / 1000} 公斤</p>
                  <p>{plan.finish}{!research && ' · ' + money(Math.round(plan.total / draft.quantity)) + '/' + plan.unit}</p>
                </>
              )}
              <p>{[needs.mode, needs.scope, needs.flavor, needs.sampleKind, needs.reviewDate && needs.reviewDate + ' 看样'].filter(Boolean).join(' · ')}</p>
              {research && (
                <div className="modeChangeNotice" role="note">
                  <b>研发询价待重新确认</b>
                  <span>数量、包装规格和目标到货日按当前需求保留。口味、配方、茶样、报价、起订量和排期需重新确认，原有排期不能直接沿用。</span>
                </div>
              )}
              {!research && !pending && (needs.scope === '只换外盒' || needs.scope === '只换内包装') &&
                <small>按整套目录估算，制版费由厂家按改版范围复核。<br /></small>}
              {(notes(needs) || contact.date) && (
                <p>{[notes(needs), contact.date && contact.date + ' 期望到货'].filter(Boolean).join(' · ')}</p>
              )}
              <small>厂家交期待确认</small>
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
        {!stale && !working && (
          <details ref={tools} className={styles.artTools}>
            <summary>排版与图片</summary>
            <small>选择包装面，可上传 Logo 和背景图，或拖动元素微调。</small>
            <div>
              <ArtEditor
                label={innerLabel}
                art={config.inner}
                form={config.form}
                surface={config.form}
                lot={config.secondArt ? lot : printLot(lot, config)}
                change={(part, layer) => editArt('inner', innerLabel, part, layer)}
              />
              {config.secondArt && (
                <ArtEditor
                  label="第二饼棉纸"
                  art={config.secondArt}
                  form="cake"
                  surface="cake"
                  lot={second ?? lot}
                  change={(part, layer) => editArt('secondArt', '第二饼棉纸', part, layer)}
                />
              )}
              {config.gift && (
                <ArtEditor
                  label="盒面"
                  art={config.gift}
                  form={config.form}
                  surface={config.pair ? 'pair' : 'box'}
                  lot={printLot(lot, config)}
                  change={(part, layer) => editArt('box', '盒面', part, layer)}
                />
              )}
            </div>
          </details>
        )}
        {stale ? (
          <p>目录有更新，请返回手动选配更新后再试。</p>
        ) : history.length ? (
          <p className={timingIssue(contact) ? styles.over : styles.ask} aria-live="polite">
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
