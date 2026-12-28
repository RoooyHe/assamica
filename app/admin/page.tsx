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
import { ClipboardList, ClipboardCheck } from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChartNoAxesCombined,
  Palette,
  Plus,
  Search,
  X,
  PenLine,
  Settings2,
  Sparkles,
  Truck,
  Layers3,
  LockKeyhole,
  ArrowRight,
  UsersRound,
} from 'lucide-react'
import {
  type Catalog,
  type Lot,
  defaultCatalog,
  lotSchema,
  catalogSchema,
  money,
  processes,
  lotRegion,
  lotVillage,
  lotSpecies,
  regions,
  villages,
  species,
} from '../../lib/catalog'
import { sitePath } from '../../lib/sitePath'

type Fees = Catalog['fees']
const feeNames = {
  cake: '棉纸印刷',
  loose: '独立袋印刷（每包）',
  gift: '单饼或散茶礼盒含内托',
  doubleGift: '双饼礼盒含内托',
  linen: '布纹纸升级',
  pearl: '珠光纸升级',
  setup: '制版费',
  foil: '标题烫金',
  threshold: '折扣起点',
  percent: '折后茶价',
}
const keys = Object.keys(feeNames) as (keyof Fees)[]
const inFen = (v: string) => Math.round(Number(v) * 100)
const range = (s: string) => s.split(' ')[0].split('–')
function fresh(): Lot {
  return {
    ...defaultCatalog.lots[0],
    id: 'LOT-' + crypto.randomUUID().slice(0, 8).toUpperCase(),
    origin: '',
    year: new Date().getFullYear(),
    cake: 0,
    loose: 0,
  }
}
function FormField({
  label,
  name,
  value,
  min = 0,
  max = 100000,
  decimal = false,
}: {
  label: string
  name: string
  value: number | string
  min?: number
  max?: number
  decimal?: boolean
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="number"
        required
        min={min}
        max={max}
        step={decimal ? '0.01' : '1'}
        defaultValue={value}
      />
    </label>
  )
}
function BatchForm({ row, onSave }: { row: Lot; onSave: (row: Lot) => void }) {
  const [err, setError] = useState('')
  const [low, high] = range(row.altitude),
    [young, old] = range(row.age)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget),
          v = (k: string) => String(data.get(k)).trim()
        const result = lotSchema.safeParse({
          ...row,
          profile: ['productName', 'description', 'specs', 'source', 'sourceUrl', 'capabilities', 'verified'].some((k) =>
            data.get(k),
          )
            ? {
                name: v('productName'),
                description: v('description'),
                specs: v('specs'),
                source: v('source'),
                url: v('sourceUrl') || undefined,
                capabilities: v('capabilities')
                  .split(/[,，、]/)
                  .map((item) => item.trim())
                  .filter(Boolean),
                verified: data.has('verified'),
              }
            : undefined,
          origin: v('origin'),
          region: v('region'),
          village: v('village'),
          species: v('species'),
          marketFactor: Number(v('marketFactor')) || 1,
          process: v('process'),
          year: Number(v('year')),
          cake: inFen(v('cake')),
          loose: inFen(v('loose')),
          altitude: v('low') + '–' + v('high') + ' m',
          age: v('young') + '–' + v('old') + ' 年',
        })
        if (!result.success) {
          setError(
            result.error.issues.some((i) => i.path[0] === 'profile')
              ? '请补齐茶款名称、说明、规格和资料出处。公开链接须为 HTTPS，不能包含登录信息。'
              : '请检查产地、年份和价格，区间下限不能超过上限。',
          )
          return
        }
        onSave(result.data)
      }}
    >
      <p className="sub">{row.id}</p>
      <div className="fields">
        <label>
          产地
          <input name="origin" required maxLength={6} defaultValue={row.origin} placeholder="如易武" />
        </label>
        <label>
          产区
          <select name="region" defaultValue={lotRegion(row)}>
            {regions.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          山头 / 村寨
          <select name="village" defaultValue={lotVillage(row)}>
            {villages.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          树种
          <select name="species" defaultValue={lotSpecies(row)}>
            {species.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          工艺
          <select name="process" defaultValue={row.process}>
            {processes.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <FormField
          name="year"
          label="原料年份"
          min={1900}
          max={new Date().getFullYear()}
          value={row.year}
        />
        <div />
        <FormField name="low" label="最低海拔（米）" value={low} max={9000} />
        <FormField name="high" label="最高海拔（米）" value={high} max={9000} />
        <FormField name="young" label="最小树龄（年）" value={young} max={5000} />
        <FormField name="old" label="最大树龄（年）" value={old} max={5000} />
        <FormField name="cake" label="饼茶单价（元 / 357 g）" min={0.01} value={row.cake / 100} decimal />
        <FormField name="loose" label="散茶单价（元 / 100 g）" min={0.01} value={row.loose / 100} decimal />
        <FormField
          name="marketFactor"
          label="山头价格系数"
          min={0.5}
          max={5}
          value={row.marketFactor ?? 1}
          decimal
        />
      </div>
      <h3>公开产品资料</h3>
      <p className="sub">留空时显示示例批次。填写后随目录发布，请勿录入内部链接或客户信息。</p>
      <div className="fields">
        <label>
          茶款名称
          <input name="productName" maxLength={40} defaultValue={row.profile?.name} />
        </label>
        <label>
          现有规格
          <input
            name="specs"
            maxLength={80}
            placeholder="如 357 g / 饼"
            defaultValue={row.profile?.specs}
          />
        </label>
      </div>
      <label>
        产品说明
        <input name="description" maxLength={180} defaultValue={row.profile?.description} />
      </label>
      <label>
        可承接范围
        <input
          name="capabilities"
          maxLength={400}
          placeholder="如外盒改版、散茶分装、新茶款研发"
          defaultValue={row.profile?.capabilities?.join('、')}
        />
      </label>
      <label>
        资料出处
        <input
          name="source"
          maxLength={120}
          placeholder="资料名称、编号及版本日期"
          defaultValue={row.profile?.source}
        />
      </label>
      <label>
        公开链接（选填）
        <input
          name="sourceUrl"
          type="url"
          maxLength={300}
          placeholder="https://"
          defaultValue={row.profile?.url}
        />
      </label>
      <label className="verifyLot">
        <input type="checkbox" name="verified" defaultChecked={row.profile?.verified} />
        厂家已核实本批次资料
      </label>
      {err && <p role="alert">{err}</p>}
      <Button className="primary">
        <Check />
        保存到草稿
      </Button>
    </form>
  )
}
function PriceForm({ fees, save }: { fees: Fees; save: (v: Fees) => void }) {
  return (
    <form
      className="pricing"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const next = { ...fees }
        for (const k of keys) {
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
        {keys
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
  const [filter, select] = useState('全部状态'),
    [query, search] = useState('')
  const [error, fail] = useState(''),
    [message, note] = useState(''),
    [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<'key' | 'local' | 'login' | 'loading'>('loading')
  const [loginMethod, setLoginMethod] = useState<'key' | 'email'>('key')
  const [adminEmail, setAdminEmail] = useState('')
  const [adminCode, setAdminCode] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [tab, switchTab] = useState(0),
    [edit, change] = useState<Lot | 'publish' | 'reset' | null>(null)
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
    if (edit) dlg.current?.showModal()
    else dlg.current?.close()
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
    <div className="factoryBar">
      <div className="wordmark">
        <Brand /> <span>厂家工作台</span>
      </div>
      <a href={(process.env.NEXT_PUBLIC_BASE_PATH || '/') + '#studio'} target="_blank" rel="noreferrer">
        查看选配器 <ArrowUpRight />
      </a>
    </div>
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
  const rows = lots.filter(
    (l) =>
      (filter === '全部状态' || l.enabled === (filter === '在售')) &&
      [
        l.origin,
        lotRegion(l),
        lotVillage(l),
        lotSpecies(l),
        l.process,
        l.id,
        l.year,
        l.profile?.name,
        l.profile?.source,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const changes = lots.filter(
    (l) => JSON.stringify(l) !== JSON.stringify(base.lots.find((prev) => prev.id === l.id)),
  )
  const styleChanged = JSON.stringify(base.templates) !== JSON.stringify(book.templates)
  const costs = keys.filter((k) => fees[k] !== base.fees[k])
  function stage(next: Catalog) {
    if (!catalogSchema.safeParse(next).success) {
      fail('在售批次的产地、年份、工艺、海拔和树龄组合不能重复。请修改后再保存。')
      return
    }
    setBook(next)
    fail('')
    change(null)
    note('草稿已更新。发布后才会影响客户报价。')
  }
  function upsert(row: Lot) {
    const exists = lots.some((l) => l.id === row.id)
    stage({ ...book!, lots: exists ? lots.map((l) => (l.id === row.id ? row : l)) : [row, ...lots] })
    if (!exists) {
      search('')
      select('全部状态')
    }
  }
  function open(state: typeof edit) {
    fail('')
    note('')
    change(state)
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
      <div className="factoryBody">
        <div className="headRow">
          <div>
            <h1>
              {
                [
                  '商品与价格',
                  '商品与价格',
                  '采购订单',
                  '包装模板',
                  '经营看板',
                  'AI 采购顾问',
                  '供货与交期',
                  '客户经营',
                  '效率对照',
                ][tab]
              }
            </h1>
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
                  : `当前版本 ${base.edition} · 在售 ${listed} / ${lots.length} 个批次`}
            </p>
          </div>
          <div className="btns" hidden={tab === 2 || tab >= 4}>
            {dirty && <button onClick={() => open('reset')}>放弃草稿</button>}
            <Button className="primary" disabled={!dirty} onClick={() => open('publish')}>
              发布更改{dirty ? '（' + (changes.length + costs.length + Number(styleChanged)) + '）' : ''}
            </Button>
          </div>
        </div>
        <div className="factoryTabs">
          {['商品批次', '费用规则', '采购订单', '包装模板', '经营看板', 'AI 设置', '供货与交期', '客户经营', '效率对照'].map(
            (label, i) => (
              <button
                key={label}
                aria-pressed={tab === i}
                onClick={() => {
                  switchTab(i)
                  note('')
                  fail('')
                }}
              >
                {
                  [
                    <Layers3 key="tea" />,
                    <Settings2 key="pricing" />,
                    <ClipboardList key="orders" />,
                    <Palette key="design" />,
                    <ChartNoAxesCombined key="metrics" />,
                    <Sparkles key="advisor" />,
                    <Truck key="supply" />,
                    <UsersRound key="crm" />,
                    <ClipboardCheck key="efficiency" />,
                  ][i]
                }
                {label}
              </button>
            ),
          )}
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
          <div className="toolbar">
            <label className="search">
              <Search />
              <input
                aria-label="搜索批次"
                placeholder="搜索产地、年份或批次编号"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <label className="filter">
              <select aria-label="筛选状态" value={filter} onChange={(e) => select(e.target.value)}>
                <option>全部状态</option>
                <option>在售</option>
                <option>已下架</option>
              </select>
              <ChevronDown />
            </label>
            <button className="secondary" onClick={() => open(fresh())}>
              <Plus />
              新增批次
            </button>
          </div>
          <div className="scrollTable">
            <table>
              <thead>
                <tr>
                  {[
                    '批次 / 产区·山头',
                    '树种 / 工艺',
                    '海拔',
                    '树龄',
                    '饼茶 / 饼',
                    '散茶 / 100 g',
                    '状态',
                    '操作',
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <strong>
                        {lotRegion(l)} · {lotVillage(l)} · {l.year}
                      </strong>
                      {changes.includes(l) && <em>草稿</em>}
                      <small>
                        {l.id} · {l.profile ? (l.profile.verified ? '已核实' : '待核实') : '示例'}
                      </small>
                      {l.profile && <small>{l.profile.name}</small>}
                    </td>
                    <td>
                      {lotSpecies(l)} · {l.process}
                    </td>
                    <td>{l.altitude}</td>
                    <td>{l.age}</td>
                    <td>{money(l.cake)}</td>
                    <td>{money(l.loose)}</td>
                    <td>
                      <span className={l.enabled ? 'sale' : 'sale off'}>
                        {l.enabled ? '在售' : '已下架'}
                      </span>
                    </td>
                    <td>
                      <div className="btns">
                        <button onClick={() => open(l)}>
                          <PenLine />
                          编辑
                        </button>
                        <button onClick={() => upsert({ ...l, enabled: !l.enabled })}>
                          {l.enabled ? '下架' : '上架'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="nothing">没有匹配的批次</p>}
          </div>
        </div>
        <div hidden={tab !== 1}>
          <PriceForm
            key={base.edition + JSON.stringify(fees)}
            fees={fees}
            save={(next) => stage({ ...book, fees: next })}
          />
        </div>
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
                : lots.some((l) => l.id === edit?.id)
                  ? '编辑批次'
                  : '新增批次'}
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
                <p key={l.id}>
                  {l.id} · {l.origin} {l.year} {l.process}　{money(l.cake)} / {money(l.loose)}　
                  {l.enabled ? '在售' : '下架'}
                </p>
              ))}
              {styleChanged && <p>包装模板 · {book.templates.map((t) => t.name).join('、')}</p>}
              {costs.map((k) => (
                <p key={k}>
                  {feeNames[k]}　
                  {k === 'threshold' ? fees[k] + ' 套' : k === 'percent' ? fees[k] + '%' : money(fees[k])}
                </p>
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
          edit && <BatchForm key={edit.id} row={edit} onSave={upsert} />
        )}
        {edit && notices}
      </dialog>
    </div>
  )
}
