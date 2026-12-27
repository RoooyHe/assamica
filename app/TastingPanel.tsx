'use client'
import { useMemo, useState } from 'react'
import PlanCode from './PlanCode'
import { criteria, roles, sampleName, type Role, type Round } from '../lib/tasting'
import type { Progress } from '../lib/customer'

export default function TastingPanel({ order, busy, act }: {
  order: Progress; busy: boolean; act: (action: unknown) => Promise<void>
}) {
  const [samples, setSamples] = useState('样品 A\n样品 B\n样品 C')
  const [choice, setChoice] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const round = order.tasting
  const base = typeof window === 'undefined' ? '' : window.location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || '')
  const links = useMemo(() => round?.invites.map(i => ({ ...i, link: i.token ? base + '/tasting#' + i.token : '' })), [round, base])
  if (!round) return <section className="tastingBox"><h3>多方协同品鉴与选样</h3><p>邀请采购、品牌和收礼人分别评价样品，意见会作为补充记录同步回询价单。</p><textarea aria-label="样品名称" value={samples} onChange={e => setSamples(e.target.value)} rows={3} /><button disabled={busy} onClick={() => act({ action: 'create', previous: 0, samples: samples.split('\n').map(s => s.trim()).filter(Boolean) })}>生成三方品鉴二维码</button></section>
  const canSync = round.status === '已收齐' && !!round.report
  return <section className="tastingBox">
    <h3>多方协同品鉴 · 第 {round.round} 轮</h3>
    <p>状态：{round.status}。二维码只含本轮样品，不含订单、联系方式或其他角色评价。</p>
    <div className="tasteCards">{links?.map(i => <div key={i.role}><b>{i.role}</b>{i.link ? <PlanCode link={i.link} invitation={'7 天有效 · 每个角色提交一次'} /> : <small>已提交或已关闭</small>}</div>)}</div>
    {round.report && <div className="tasteReport"><b>{round.report.source} 汇总</b><p>共识：{round.report.consensus}</p><p>分歧：{round.report.differences}</p><p>建议：{round.report.suggestions}</p></div>}
    {round.status === '已收齐' && !round.report && <button disabled={busy} onClick={() => act({ action: 'summarize', round: round.round })}>生成 AI 汇总意见</button>}
    {canSync && <div><label>采购方确认选样
      <select value={choice ?? ''} onChange={e => setChoice(e.target.value === '' ? null : Number(e.target.value))}><option value="">请选择</option>{round.samples.map((s, i) => <option key={s} value={i}>{sampleName(round.samples, i)}</option>)}</select>
    </label><input aria-label="同步备注" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="给厂家复核的调整要求（可选）" /><button disabled={busy || choice === null} onClick={() => act({ action: 'sync', round: round.round, choice, source: round.report!.source, note })}>确认并同步回询价单</button></div>}
    {(round.status === '征集中' || round.status === '已收齐') && <button disabled={busy} onClick={() => act({ action: 'cancel', round: round.round })}>关闭本轮</button>}
    {(round.status === '已同步' || round.status === '已撤销' || round.status === '已过期') && <button disabled={busy} onClick={() => act({ action: 'create', previous: round.round, samples: round.samples })}>按同一组样品发起新一轮</button>}
    <small>采购方确认只会追加品鉴补充，不会改写原报价、数量或交期。</small>
  </section>
}
