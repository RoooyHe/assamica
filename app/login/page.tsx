'use client'

import { FormEvent, useState } from 'react'
import { ArrowRight, Check, LockKeyhole, QrCode } from 'lucide-react'
import { brandName } from '../../lib/brand'
import { sitePath } from '../../lib/sitePath'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [sent, setSent] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [wechatBusy, setWechatBusy] = useState(false)
  async function requestCode(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('')
    try {
      const res = await fetch(sitePath('/api/auth/request-code'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '验证码发送失败。')
      setSent(true)
      setMessage(data.devCode ? `开发验证码：${data.devCode}` : '验证码已发送，请查收邮件。')
    } catch (error) { setMessage(error instanceof Error ? error.message : '验证码发送失败。') } finally { setBusy(false) }
  }
  async function verify(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMessage('')
    try {
      const res = await fetch(sitePath('/api/auth/verify-code'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code, name }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '登录失败。')
      const next = new URLSearchParams(location.search).get('next')
      location.assign(sitePath(next && next.startsWith('/') ? next : '/'))
    } catch (error) { setMessage(error instanceof Error ? error.message : '登录失败。') } finally { setBusy(false) }
  }
  async function wechat() {
    setWechatBusy(true); setMessage('')
    try {
      const res = await fetch(sitePath('/api/auth/wechat/start'))
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '微信登录尚未配置。')
      location.assign(data.url)
    } catch (error) { setMessage(error instanceof Error ? error.message : '微信登录暂不可用。'); setWechatBusy(false) }
  }
  return <main className="authPage" style={{ minHeight: '100dvh', background: '#f6f4ed', display: 'grid', gridTemplateRows: '1fr', placeItems: 'center', padding: 24, color: '#153f33' }}>
    <section style={{ width: 'min(100%, 430px)', background: '#fffefa', border: '1px solid #dfe7df', borderRadius: 20, padding: '36px 32px', boxShadow: '0 20px 60px #153f3312' }}>
      <a href={sitePath('/')} style={{ color: '#153f33', textDecoration: 'none', fontFamily: 'serif', fontSize: 24 }}>{brandName}</a>
      <div style={{ marginTop: 34, display: 'flex', alignItems: 'center', gap: 10 }}><LockKeyhole size={20} /><h1 style={{ margin: 0, fontSize: 26 }}>登录与注册</h1></div>
      <p style={{ color: '#60776c', lineHeight: 1.7 }}>登录后可以保存定制方案、查看询价进度。邮箱验证码无需设置密码。</p>
      <form onSubmit={sent ? verify : requestCode} style={{ display: 'grid', gap: 14 }}>
        {!sent && <label style={{ display: 'grid', gap: 6 }}>邮箱地址<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" autoComplete="email" style={inputStyle} /></label>}
        {sent && <><label style={{ display: 'grid', gap: 6 }}>邮箱地址<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} /></label><label style={{ display: 'grid', gap: 6 }}>称呼（可选）<input value={name} onChange={(e) => setName(e.target.value)} placeholder="采购负责人" style={inputStyle} /></label><label style={{ display: 'grid', gap: 6 }}>6 位验证码<input inputMode="numeric" pattern="[0-9]{6}" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="000000" style={inputStyle} /></label></>}
        <button type="submit" disabled={busy} style={buttonStyle}>{sent ? <>完成登录 <Check size={18} /></> : <>发送邮箱验证码 <ArrowRight size={18} /></>}</button>
      </form>
      {sent && <button type="button" onClick={() => { setSent(false); setCode(''); setMessage('') }} style={linkButton}>更换邮箱</button>}
      <div style={{ borderTop: '1px solid #e4e9e4', margin: '24px 0 18px', paddingTop: 18 }}><button type="button" onClick={wechat} disabled={wechatBusy} style={wechatButton}><QrCode size={18} />微信扫码登录</button></div>
      {message && <p role="status" style={{ marginBottom: 0, color: message.includes('开发验证码') ? '#956336' : '#a3483d', lineHeight: 1.6 }}>{message}</p>}
    </section>
  </main>
}

const inputStyle = { border: '1px solid #cbd8cf', borderRadius: 10, padding: '11px 12px', fontSize: 16, background: '#fffefa', color: '#153f33' }
const buttonStyle = { border: 0, borderRadius: 10, padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: '#153f33', color: '#fff', fontSize: 16, cursor: 'pointer' }
const wechatButton = { ...buttonStyle, width: '100%', background: '#edf5ef', color: '#153f33', border: '1px solid #b9d2bf' }
const linkButton = { border: 0, background: 'none', color: '#60776c', marginTop: 12, padding: 0, cursor: 'pointer' }
