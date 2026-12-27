'use client'
import { useEffect, useState } from 'react'
import { criteria, sampleName, type Role } from '../../lib/tasting'

export default function TastingPage() {
  const [token, setToken] = useState('')
  const [invite, setInvite] = useState<{ role: Role; samples: string[]; expires: number; submitted: boolean } | null>(null)
  const [ratings, setRatings] = useState<number[][]>([])
  const [choice, setChoice] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    const value = location.hash.slice(1)
    setToken(value)
    if (!/^[0-9a-f]{48}$/.test(value)) return setMessage('邀请链接无效，请重新扫码。')
    fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/tasting', {
      method: 'POST', headers: { 'X-Tasting': value, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'view' }),
    }).then(async r => {
      const data = await r.json()
      if (!r.ok) throw new Error(data.error)
      setInvite(data)
      setRatings(data.samples.map(() => Array(criteria[data.role as Role].length).fill(0)))
    }).catch(e => setMessage(e.message || '邀请已失效。'))
  }, [])
  if (!invite) return <main className="tastingPublic"><h1>茶礼品鉴</h1><p>{message || '正在读取邀请…'}</p></main>
  const dimensions = criteria[invite.role]
  async function submit() {
    if (choice === null || ratings.some(row => row.some(n => !n))) return setMessage('请给每个样品的全部维度评分，并选择首选。')
    const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/tasting', {
      method: 'POST', headers: { 'X-Tasting': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'vote', ballot: { ratings, choice, comment } }),
    })
    const data = await res.json()
    setMessage(res.ok ? '评价已提交，感谢你的品鉴。' : data.error || '提交失败，请重试。')
    if (res.ok) setInvite(current => current ? { ...current, submitted: true } : current)
  }
  return <main className="tastingPublic"><h1>茶礼品鉴</h1><p className="tasteRole">你的角色是 <b>{invite.role}</b>。请按真实体验评价，不需要填写订单信息。</p>
    {invite.samples.map((s, i) => <fieldset key={s}><legend>{sampleName(invite.samples, i)}</legend>{dimensions.map((d, j) => <label key={d}>{d}<span className="stars">{[1,2,3,4,5].map(n => <button disabled={invite.submitted} type="button" className={ratings[i]?.[j] === n ? 'on' : ''} key={n} aria-label={d + n + '分'} onClick={() => setRatings(rows => rows.map((row, x) => x === i ? row.map((v, y) => y === j ? n : v) : row))}>{n}</button>)}</span></label>)}</fieldset>)}
    <label>首选样品<select disabled={invite.submitted} value={choice ?? ''} onChange={e => setChoice(e.target.value === '' ? null : Number(e.target.value))}><option value="">请选择</option>{invite.samples.map((s, i) => <option value={i} key={s}>{sampleName(invite.samples, i)}</option>)}</select></label>
    <label>补充意见<textarea disabled={invite.submitted} maxLength={300} value={comment} onChange={e => setComment(e.target.value)} placeholder="可以写下最满意和需要调整的地方" /></label>
    <button disabled={invite.submitted} onClick={submit}>{invite.submitted ? '已提交' : '提交评价'}</button>{message && <p role="status">{message}</p>}
  </main>
}
