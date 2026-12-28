'use client'
import Brand from '../Brand'
import { Button } from '../ui/button'
import Metrics from './Metrics'
import AdvisorSettings from './AdvisorSettings'
import SupplySettings from './SupplySettings'
import Crm from './Crm'
import Efficiency from './Efficiency'
import Styles from './Styles'
import Orders from './Orders'
import Products from './Products'
import FormField from './FormField'
import { feeKeys, feeNames, feeValue, lotChanges, type Revision } from './diff'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowUpRight,
  Check,
  ChartNoAxesCombined,
  Palette,
  Settings2,
  Sparkles,
  Truck,
  Layers3,
  LockKeyhole,
  ArrowRight,
  X,
  ClipboardList,
  ClipboardCheck,
  UsersRound,
} from 'lucide-react'
import { type Catalog, catalogSchema } from '../../lib/catalog'
import { sitePath } from '../../lib/sitePath'

type Fees = Catalog['fees']
const inFen = (v: string) => Math.round(Number(v) * 100)
const adminTabs = [
  '商品批次',
  '费用规则',
  '采购订单',
  '包装模板',
  '经营看板',
  'AI 设置',
  '供货与交期',
  '客户经营',
  '效率对照',
] as const
const adminGroups = [
  { label: '目录管理', tabs: [0, 1, 3] },
  { label: '业务运营', tabs: [2, 4, 6, 7, 8] },
  { label: '系统设置', tabs: [5] },
] as const
const tabIcons = [
  Layers3,
  Settings2,
  ClipboardList,
  Palette,
  ChartNoAxesCombined,
  Sparkles,
  Truck,
  UsersRound,
  ClipboardCheck,
] as const
function PriceForm({ fees, save }: { fees: Fees; save: (v: Fees) => void }) {
  return (
    <form
      className="pricing"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const next = { ...fees }
        for (const k of feeKeys) {
          const value = String(data.get(k))
          next[k] = k === 'threshold' || k === 'percent' ? Number(value) : inFen(value)
        }
        save(next)
      }}
    >
      <h3>包装与工艺</h3>
      <p className="sub">
        每个启用的定制面收一次制版费。烫金按实际印次计费，双饼装每套含两张棉纸和一个盒盖。
      </p>
      <div className="fields">
        {feeKeys
          .filter((k) => k !== 'threshold' && k !== 'percent')
          .map((k) => (
            <FormField
              key={k}
              name={k}
              label={
                feeNames[k] +
                (k === 'setup' ? '（元 / 面）' : k === 'foil' ? '（元 / 印次）' : '（元 / 件）')
              }
              value={fees[k] / 100}
              decimal
            />
          ))}
      </div>
      <h3>批量折扣</h3>
      <p className="sub">只对茶叶单价打折。散茶按克重折算，装盒按盒数、无盒按包数判断折扣。</p>
      <div className="fields">
        <FormField label="折扣起点（套）" name="threshold" value={fees.threshold} min={10} max={500} />
        <FormField label="折后茶价（%）" name="percent" value={fees.percent} min={1} max={100} />
      </div>
      <Button className="primary">
        <Check />
        保存费用到草稿
      </Button>
    </form>
  )
}
export default function Admin() {
  const [base, setBase] = useState<Catalog | null>(null),
    [book, setBook] = useState<Catalog | null>(null)
  const [error, fail] = useState(''),
    [message, note] = useState(''),
    [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'key' | 'local' | 'login' | 'loading'>('loading')
  const [loginMethod, setLoginMethod] = useState<'key' | 'email'>('key')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminCode, setAdminCode] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [tab, switchTab] = useState(0),
    [edit, change] = useState<'publish' | 'reset' | 'history' | null>(null)
  const [revisions, showRevisions] = useState<Revision[] | null>(null)
  const key = useRef(''),
    dlg = useRef<HTMLDialogElement>(null)
  async function request(next?: Catalog) {
    setBusy(true)
    fail('')
    note('')
    try {
      const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/admin/catalog', {
        method: next ? 'PUT' : 'GET',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(key.current ? { Authorization: 'Bearer ' + key.current } : {}),
        },
        body: next ? JSON.stringify(next) : undefined,
      })
      const data = await res.json()
      if (!res.ok) {
        if (!next) setMode('login')
        if (next || res.status !== 401 || key.current) fail(data.error || '目录读取失败。')
        return
      }
      if (!next) setMode(data.local ? 'local' : 'key')
      setBook(data.book)
      setBase(data.book)
      if (next) {
        change(null)
        note('发布成功，选配器已使用 ' + data.book.edition + ' 版目录。')
      }
    } catch {
      fail('连接失败，请重试。')
      if (!next) setMode('login')
    } finally {
      setBusy(false)
    }
  }
  async function emailLogin() {
    setBusy(true)
    fail('')
    try {
      if (!emailSent) {
        const res = await fetch(sitePath('/api/auth/request-code'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail }) })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || '验证码发送失败。')
        setEmailSent(true)
        note(data.devCode ? `开发验证码：${data.devCode}` : '验证码已发送，请查收邮件。')
      } else {
        const res = await fetch(sitePath('/api/auth/verify-code'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: adminEmail, code: adminCode }) })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || '登录失败。')
        await request()
      }
    } catch (e) { fail(e instanceof Error ? e.message : '登录失败。') } finally { setBusy(false) }
  }
  useEffect(() => {
    request()
  }, [])
  useEffect(() => {
    if (edit) {
      if (!dlg.current?.open) dlg.current?.showModal()
    } else dlg.current?.close()
  }, [edit])
  const dirty = JSON.stringify(base) !== JSON.stringify(book)
  useEffect(() => {
    if (!dirty) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const top = (
    <header className="factoryBar">
      <div className="wordmark">
        <Brand />
        <span>厂家工作台</span>
      </div>
      <div className="factoryBarActions">
        <span className="systemState"><i />系统在线</span>
        <a href={(process.env.NEXT_PUBLIC_BASE_PATH || '/') + '#studio'} target="_blank" rel="noreferrer">
          查看选配器 <ArrowUpRight />
        </a>
      </div>
    </header>
  )
  if (!book || !base)
    return (
      <div className="factory">
        {top}
        <form
          className="login"
          onSubmit={(e) => {
            e.preventDefault()
            if (loginMethod === 'email') emailLogin()
            else {
              key.current = String(new FormData(e.currentTarget).get('key'))
              request()
            }
          }}
        >
          {mode === 'loading' ? (
            <p>正在读取目录…</p>
          ) : (
            <>
              <div className="loginTitle">
                <LockKeyhole />
                <h2>厂家登录</h2>
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button type="button" aria-pressed={loginMethod === 'key'} className={loginMethod === 'key' ? 'active' : ''} onClick={() => { setLoginMethod('key'); setEmailSent(false) }}>管理密钥</button>
                <button type="button" aria-pressed={loginMethod === 'email'} className={loginMethod === 'email' ? 'active' : ''} onClick={() => setLoginMethod('email')}>邮箱验证码</button>
              </div>
              {loginMethod === 'key' ? <label>
                管理密钥
                <input autoComplete="current-password" type="password" name="key" required />
              </label> : <>
                <label>管理员邮箱<input type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@company.com" /></label>
                {emailSent && <label>6 位验证码<input inputMode="numeric" pattern="[0-9]{6}" required value={adminCode} onChange={(e) => setAdminCode(e.target.value)} /></label>}
              </>}
              {error && <p role="alert">{error}</p>}
              <Button className="primary" disabled={busy}>
                进入后台 <ArrowRight />
              </Button>
            </>
          )}
        </form>
      </div>
    )
  const { lots, fees } = book
  const listed = lots.filter((l) => l.enabled).length
  const changes = lots.filter(
    (l) => JSON.stringify(l) !== JSON.stringify(base.lots.find((prev) => prev.id === l.id)),
  )
  const styleChanged = JSON.stringify(base.templates) !== JSON.stringify(book.templates)
  const costs = feeKeys.filter((k) => fees[k] !== base.fees[k])
  function stage(next: Catalog) {
    if (!catalogSchema.safeParse(next).success) {
      fail('在售批次的产地、年份、工艺、海拔和树龄组合不能重复。请修改后再保存。')
      note('')
      return false
    }
    setBook(next)
    fail('')
    note('草稿已更新。发布后才会影响客户报价。')
    return true
  }
  function open(state: typeof edit) {
    fail('')
    note('')
    change(state)
  }
  async function openHistory() {
    open('history')
    showRevisions(null)
    try {
      const res = await fetch(
        (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/admin/catalog?history=1',
        {
          cache: 'no-store',
          headers: key.current ? { Authorization: 'Bearer ' + key.current } : {},
        },
      )
      const data = await res.json()
      if (!res.ok) fail(data.error || '发布记录读取失败。')
      else showRevisions(data.revisions)
    } catch {
      fail('连接失败，请重试。')
    }
  }
  const notices = (
    <>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </>
  )
  return (
    <div className="factory">
      {top}
      <div className="factoryShell">
        <aside className="factorySidebar" aria-label="工作台导航">
          <div className="sidebarHeading">工作台</div>
          {adminGroups.map((group) => (
            <div className="sidebarGroup" key={group.label}>
              <small>{group.label}</small>
              {group.tabs.map((i) => {
                const Icon = tabIcons[i]
                return (
                  <button
                    key={adminTabs[i]}
                    className={tab === i ? 'active' : ''}
                    aria-current={tab === i ? 'page' : undefined}
                    onClick={() => {
                      switchTab(i)
                      note('')
                      fail('')
                    }}
                  >
                    <Icon />
                    <span>{adminTabs[i]}</span>
                  </button>
                )
              })}
            </div>
          ))}
          <div className="sidebarFooter">
            <span className="sidebarDot" />
            {mode === 'local' ? '本机开发模式' : '生产管理环境'}
          </div>
        </aside>
        <main className="factoryMain">
          <div className="factoryBody">
            <div className="headRow">
              <div className="pageHeading">
                <div className="breadcrumb">厂家工作台 <span>/</span> {adminTabs[tab]}</div>
                <h1>{adminTabs[tab]}</h1>
            <p className="sub">
              {mode === 'local' ? '本机开发模式' : '厂家管理'} ·{' '}
              {tab === 6
                ? '按已发布批次管理供货，单独保存后生效。'
                : tab === 7
                  ? '客户档案、内部跟进与复购方案预览。'
                : tab === 5
                  ? '模型设置单独保存，无需发布商品目录。'
                : tab === 8
                  ? '记录传统人工咨询与添茶的同任务对照结果。'
                  : (
                    <>
                      当前版本{' '}
                      <button type="button" className="verLink" title="查看发布记录" onClick={openHistory}>
                        {base.edition}
                      </button>{' '}
                      · 在售 {listed} / {lots.length} 个批次
                    </>
                  )}
            </p>
          </div>
          <div className="btns" hidden={tab === 2 || tab >= 4}>
            {dirty && <button onClick={() => open('reset')}>放弃草稿</button>}
            <Button className="primary" disabled={!dirty} onClick={() => open('publish')}>
              发布更改{dirty ? '（' + (changes.length + costs.length + Number(styleChanged)) + '）' : ''}
            </Button>
          </div>
        </div>
          <div className="mobileTabs" aria-label="工作台导航">
            {adminTabs.map((label, i) => {
              const Icon = tabIcons[i]
              return <button key={label} aria-pressed={tab === i} onClick={() => switchTab(i)}><Icon />{label}</button>
            })}
          </div>
        {!edit && notices}
        {tab === 5 && <AdvisorSettings token={key.current} />}
        {tab === 6 && <SupplySettings key={base.edition} book={base} token={key.current} />}
        {tab === 4 && <Metrics token={key.current} />}
        {tab === 7 && <Crm token={key.current} />}
        {tab === 8 && <Efficiency token={key.current} />}
        {tab === 3 && <Styles key={base.edition} book={book} stage={stage} />}
        {tab === 2 && <Orders token={key.current} />}
        <div hidden={tab !== 0}>
          <Products book={book} base={base} stage={stage} error={error} fail={fail} />
        </div>
        <div hidden={tab !== 1}>
          <PriceForm
            key={base.edition + JSON.stringify(fees)}
            fees={fees}
            save={(next) => stage({ ...book, fees: next })}
          />
        </div>
          </div>
        </main>
      </div>
      <dialog
        ref={dlg}
        onCancel={(e) => {
          e.preventDefault()
          if (!busy) open(null)
        }}
      >
        <div className="headRow">
          <h2>
            {edit === 'publish'
              ? '核对发布内容'
              : edit === 'reset'
                ? '放弃未发布的更改？'
                : '发布记录'}
          </h2>
          <button aria-label="关闭" disabled={busy} onClick={() => open(null)}>
            <X />
          </button>
        </div>
        {edit === 'publish' ? (
          <>
            <p className="sub">本次更改会同步到选配器，已保存的采购单保留原价。</p>
            {!listed && <p role="alert">全部茶品将下架，客户将无法选购。</p>}
            <div className="review">
              {changes.map((l) => (
                <div key={l.id} className="reviewItem">
                  <b>
                    {l.id} · {l.origin} {l.year} {l.process}
                  </b>
                  {lotChanges(
                    base.lots.find((prev) => prev.id === l.id),
                    l,
                  ).map((c) => (
                    <small key={c.label}>
                      {c.label}：{c.from ? c.from + ' → ' : ''}
                      {c.to}
                    </small>
                  ))}
                </div>
              ))}
              {styleChanged && (
                <div className="reviewItem">
                  <b>包装模板</b>
                  <small>{book.templates.map((t) => t.name).join('、')}</small>
                </div>
              )}
              {costs.map((k) => (
                <div key={k} className="reviewItem">
                  <b>{feeNames[k]}</b>
                  <small>
                    {feeValue(k, base.fees[k])} → {feeValue(k, fees[k])}
                  </small>
                </div>
              ))}
            </div>
            <Button className="primary" disabled={busy} onClick={() => request(book)}>
              {busy ? '发布中…' : '确认发布'}
            </Button>
          </>
        ) : edit === 'reset' ? (
          <Button
            className="primary"
            onClick={() => {
              setBook(base)
              open(null)
            }}
          >
            确认放弃
          </Button>
        ) : (
          <>
            <p className="sub">每次发布都会保存一条目录快照，历史采购单保留原价。</p>
            {revisions ? (
              <ol className="historyList">
                {revisions.map((r) => (
                  <li key={r.revision}>
                    <b>{r.edition}</b>
                    {r.edition === base.edition && <em>当前</em>}
                    <small>
                      {new Date(r.created).toLocaleString('zh-CN', { hour12: false })} · 在售{' '}
                      {r.enabled} / {r.lots} 个批次
                    </small>
                  </li>
                ))}
              </ol>
            ) : (
              !error && <p className="sub">正在读取…</p>
            )}
          </>
        )}
        {edit && notices}
      </dialog>
    </div>
  )
}
