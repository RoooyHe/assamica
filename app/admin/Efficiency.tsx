'use client'

import { useEffect, useState } from 'react'
import { sitePath } from '../../lib/sitePath'

type Trial = { id: string; task: string; method: string; durationSec: number; rounds: number; missingFields: number; errors: number; changeAccuracy: number; satisfaction: number; reuseIntent: number; notes: string; created: number }

const initial = { task: '500 盒活动伴手礼询价', method: '添茶', durationSec: '300', rounds: '4', missingFields: '0', errors: '0', changeAccuracy: '100', satisfaction: '8', reuseIntent: '8', notes: '' }

export default function Efficiency({ token }: { token: string }) {
  const [form, setForm] = useState(initial), [rows, setRows] = useState<Trial[]>([]), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const auth: Record<string, string> = token ? { Authorization: 'Bearer ' + token } : {}
  async function load() {
    const res = await fetch(sitePath('/api/admin/efficiency'), { cache: 'no-store', headers: auth })
    const data = await res.json()
    if (!res.ok) throw Error(data.error || '效率记录读取失败。')
    setRows(data.trials || [])
  }
  useEffect(() => { void load().catch((e) => setError(e.message)) }, [])
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const res = await fetch(sitePath('/api/admin/efficiency'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify(form) })
      const data = await res.json()
      if (!res.ok) throw Error(data.error || '效率记录保存失败。')
      setMessage('效率记录已保存。'); setForm(initial); await load()
    } catch (e) { setError(e instanceof Error ? e.message : '效率记录保存失败。') } finally { setBusy(false) }
  }
  const input = (key: keyof typeof form, label: string, type = 'number') => <label>{label}<input type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
  return <section className="efficiencyPanel"><h2>询价效率对照记录</h2><p className="sub">使用同一采购任务分别记录人工咨询和添茶结果，保留原始记录供后续导出分析。</p><form onSubmit={save}><label>采购任务<input value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value })} /></label><label>方式<select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}><option>添茶</option><option>传统人工咨询</option></select></label><div className="efficiencyFields">{input('durationSec', '完成时间（秒）')}{input('rounds', '沟通轮次')}{input('missingFields', '缺失字段数')}{input('errors', '错误字段数')}{input('changeAccuracy', '变更准确率（0–100）')}{input('satisfaction', '满意度（0–10）')}{input('reuseIntent', '继续使用意愿（0–10）')}</div><label>备注<textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label><button className="primary" disabled={busy}>保存记录</button></form>{error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}<div className="crmTable"><table><thead><tr><th>任务</th><th>方式</th><th>时间</th><th>轮次</th><th>缺失/错误</th><th>变更准确率</th><th>满意度</th><th>记录时间</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.task}</td><td>{row.method}</td><td>{row.durationSec}s</td><td>{row.rounds}</td><td>{row.missingFields}/{row.errors}</td><td>{row.changeAccuracy}%</td><td>{row.satisfaction}/10</td><td>{new Date(row.created).toLocaleString('zh-CN')}</td></tr>)}</tbody></table>{!rows.length && <p className="sub">暂无效率记录。</p>}</div></section>
}
