'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  Bookmark,
  ClipboardList,
  LogIn,
  FileDown,
  Check,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  X,
  Trash2,
  Mail,
  Copy,
  Info,
  MapPin,
  CalendarDays,
  Mountain,
  TreePine,
  Sprout,
} from 'lucide-react'
import {
  type Art,
  type Contact,
  type Draft,
  type Form,
  type Lot,
  active,
  boxContents,
  defaultSachet,
  defaultSignFont,
  maxPerBox,
  purchaseUnit,
  sachetWeights,
  type Sachet,
  printLot,
  configSchema,
  contactSchema,
  enterpriseSheet,
  describe,
  fonts,
  forms,
  type Catalog,
  materials,
  initial,
  money,
  palettes,
  patterns,
  quote,
  lotRegion,
  lotVillage,
  lotSpecies,
} from '../lib/catalog'
import type { View } from '../lib/scene'
import { Button } from './ui/button'
import { Accordion } from './ui/accordion'
import { Section } from './ui/section'
import Brand from './Brand'
import DrawerGrip from './DrawerGrip'
import Templates from './Templates'
import { applyTheme, themes, themeStart } from '../lib/themes'
import Preview from './Preview'
import { CardControls } from './CardStudio'
import Customer from './Customer'
import Advisor, { AdvisorButton } from './Advisor'
import { syncInquiry, type Needs, type Selection } from '../lib/advisor'
import { inquiryIssue, specQuestion, timingIssue } from '../lib/inquiry'
import InquirySheet from './InquirySheet'
import InquiryFields from './InquiryFields'
import ProductInfo from './ProductInfo'
import DeliveryCheck, { useDelivery } from './Delivery'
import { adjust, deliverySummary } from '../lib/supply'
import PlanCode from './PlanCode'
import type { Ticket } from '../lib/customer'
import './customer.css'
import ArtEditor from './ArtEditor'
import { orientSign, orientTitle, type Surface } from '../lib/placement'
import { track } from '../lib/analytics'
import { sitePath } from '../lib/sitePath'
import './editor.css'

const steps = ['选择茶品', '单品包装', '定制礼盒', '确认采购']
const storageKey = 'assamica:designs:v1'
type Saved = { id?: string; draft: Draft; time: string }
type Receipt = Ticket & { status: string; draft?: string }
const blank = { name: '', address: '', date: '', note: '' }

function PackIcon({ cake }: { cake: boolean }) {
  return (
    <svg
      viewBox="0 0 72 60"
      className="pack-icon"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      aria-hidden
    >
      {cake ? (
        <g transform="rotate(-15 36 30)">
          <path d="M8 27v7c0 10 11 16 28 16s28-6 28-16v-7" fill="#e9dfc9" />
          <ellipse cx="36" cy="26" rx="28" ry="16" fill="#faf6ec" />
          <ellipse cx="36" cy="26" rx="23" ry="12.7" strokeWidth=".9" />
          {Array.from({ length: 34 }, (_, i) => {
            const a = (i * Math.PI) / 17
            return (
              <path
                strokeWidth=".72"
                key={i}
                d={`M${(36 + 24 * Math.cos(a)).toFixed(2)} ${(26 + 13.4 * Math.sin(a)).toFixed(2)}l${(3.8 * Math.cos(a + 0.35)).toFixed(2)} ${(2.6 * Math.sin(a + 0.35)).toFixed(2)}`}
              />
            )
          })}
          <path d="m24 30 8-7 8 7m-5-5 4-5 9 10M29 32h15" strokeWidth="1.2" />
        </g>
      ) : (
        <g>
          <path d="M25 6q0-2 2-2h11l1 2 1-2h5q2 0 2 2v45l-1 5H26l-1-5z" fill="#e3ead8" />
          <path d="M25 8h22M25 50h22M26 53h20M31 15h10M32 44h8" strokeWidth="1" />
          <path d="M36 20v5m0 3v5m0 3v4" strokeWidth="3" />
        </g>
      )}
    </svg>
  )
}
function Select({
  label,
  values,
  value,
  onChange,
  icon,
}: {
  label: string
  values: string[]
  value: string
  onChange: (v: string) => void
  icon?: React.ReactNode
}) {
  return (
    <label className="field">
      {label}
      <span className="select">
        {icon}
        <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
          {values.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <ChevronDown />
      </span>
    </label>
  )
}
function Choices({
  items,
  selected,
  onPick,
}: {
  items: string[]
  selected: number
  onPick: (i: number) => void
}) {
  return (
    <div className="choices">
      {items.map((t, i) => (
        <button key={t} aria-pressed={selected === i} onClick={() => onPick(i)}>
          {t}
        </button>
      ))}
    </div>
  )
}
function Editor({
  applySet,
  book,
  art,
  change,
  fee,
  surface,
  form,
  lot,
}: {
  applySet?: (index: number) => void
  book: Catalog
  surface: Surface
  form: Form
  lot: Lot
  fee: number
  art: Art
  change: (part: Partial<Art>) => void
}) {
  return (
    <>
      <Templates
        applySet={applySet}
        presets={book.templates}
        art={art}
        surface={surface}
        lot={lot}
        form={form}
        change={change}
      />
      <div className="field">
        包装配色
        <div className="colors">
          {palettes.map((p, i) => i < themeStart || i === art.color || i === art.pattern ? (
            <button key={i} aria-pressed={i === art.color} onClick={() => change({ color: i })}>
              <i style={{ background: p.base, color: p.ink }}>{art.color === i && <Check />}</i>
              {p.name}
            </button>
          ) : null)}
        </div>
      </div>
      <Accordion
        type="single"
        collapsible
        className="folds"
        defaultValue={art.title.trim() ? undefined : 'text'}
      >
        <Section
          value="text"
          title="文字与字体"
          summary={[art.title || '请填写标题', fonts[art.font]].join(' · ')}
        >
          <label className="field">
            标题
            <div className="input">
              <input
                placeholder="请输入标题"
                value={art.title}
                maxLength={6}
                onChange={(e) => change({ title: e.target.value })}
              />
              <small>{art.title.length}/6</small>
            </div>
          </label>
          <label className="field">
            落款
            <div className="input">
              <input
                placeholder="选填"
                value={art.sign}
                maxLength={8}
                onChange={(e) => change({ sign: e.target.value })}
              />
              <small>{art.sign.length}/8</small>
            </div>
          </label>
          <div className="two">
            <Select
              label="标题字体"
              values={fonts}
              value={fonts[art.font]}
              onChange={(v) => change({ font: fonts.indexOf(v) })}
            />
            <Select
              label="落款字体"
              values={fonts}
              value={fonts[art.signFont ?? defaultSignFont]}
              onChange={(v) => change({ signFont: fonts.indexOf(v) })}
            />
          </div>
          <div className="two">
            <Select
              label="标题方向"
              values={['竖排', '横排']}
              value={art.layout?.horizontal ? '横排' : '竖排'}
              onChange={(v) => change({ layout: orientTitle(surface, art, v === '横排').layout })}
            />
            <Select
              label="落款方向"
              values={['竖排', '横排']}
              value={art.layout?.signHorizontal ? '横排' : '竖排'}
              onChange={(v) => change({ layout: orientSign(surface, art, v === '横排').layout })}
            />
          </div>
          <p className="muted">可用中文、字母、数字、空格和间隔号「·」。</p>
        </Section>
        <Section
          value="finish"
          title="图案与工艺"
          summary={[
            art.background ? '自定义背景' : patterns[art.pattern],
            art.foil ? '烫金' : '彩印',
            surface === 'box' || surface === 'pair' ? materials[art.material ?? 0] : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          <Select
            label="图案"
            values={art.background ? ['自定义背景', ...patterns] : patterns}
            value={art.background ? '自定义背景' : patterns[art.pattern]}
            onChange={(v) => {
              if (v !== '自定义背景') change({ pattern: patterns.indexOf(v), background: undefined })
            }}
          />
          <div className="field">
            标题工艺
            <Choices
              items={['彩印', '烫金 +' + money(fee) + '/次']}
              selected={art.foil ? 1 : 0}
              onPick={(i) => change({ foil: !!i })}
            />
          </div>
          {(surface === 'box' || surface === 'pair') && (
            <div className="field">
              礼盒面纸
              <Choices
                items={['哑光纸', '布纹纸 +' + money(book.fees.linen), '珠光纸 +' + money(book.fees.pearl)]}
                selected={art.material ?? 0}
                onPick={(material) => change({ material })}
              />
            </div>
          )}
        </Section>
      </Accordion>
      <ArtEditor art={art} change={change} surface={surface} lot={lot} form={form} />
    </>
  )
}
export default function Configurator({
  live,
  catalog,
  advisorOnline,
  selection,
  entry,
}: {
  live: boolean
  catalog: Catalog
  advisorOnline: boolean
  selection?: Selection
  entry?: 'plans' | 'customer' | 'advisor'
}) {
  const [advising, setAdvising] = useState(entry === 'advisor')
  const [guideNeeds, setGuideNeeds] = useState(selection?.needs)
  const [modelEnabled, setModelEnabled] = useState(advisorOnline)
  const [session, setSession] = useState(0)
  function closeAdvisor() {
    setAdvising(false)
    setExpanded(step === 3)
  }
  function resetAdvisor() {
    setGuideNeeds(undefined)
    closeAdvisor()
    setSession((s) => s + 1)
  }
  const [expanded, setExpanded] = useState(false)
  const [cardPreview, setCardPreview] = useState(false)
  const [editingSecond, editSecond] = useState(false)
  const [makingPdf, makePdf] = useState(false)
  const [book, setBook] = useState(catalog)
  const [latest, setLatest] = useState<Catalog | null>(null)
  const { lots, fees } = book
  const processes = [...new Set(lots.map((l) => l.process))]
  const years = [...new Set(lots.map((l) => l.year))].sort((a, b) => a - b)
  const [draft, setDraft] = useState(() => selection?.draft ?? initial(catalog)),
    [step, setStep] = useState(0),
    [view, show] = useState<View>(selection?.view ?? 'all')
  const [notice, tell] = useState(''),
    [saved, setSaved] = useState<Saved[]>([]),
    [accountUser, setAccountUser] = useState(false)
  const [contact, setContact] = useState<Contact>(selection?.contact ?? blank),
    [busy, wait] = useState(false)
  const [receipt, done] = useState<Receipt | null>(null),
    [error, report] = useState('')
  const [ticket, startTicket] = useState<Ticket | null>(null)
  const [modal, setModal] = useState<'customer' | 'plans' | 'fees' | 'email' | null>(
    entry === 'plans' || entry === 'customer' ? entry : null,
  )
  const panel = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null)
  const intent = useRef({ key: '', body: '' })
  const [amount, setAmount] = useState(String(draft.quantity))
  useEffect(() => {
    if (notice) panel.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'center' })
  }, [notice])
  useEffect(() => {
    setExpanded(step === 3 || advising)
    panel.current?.scrollTo(0, 0)
  }, [step, advising])
  const config = useMemo(() => active(draft), [draft]),
    { form, inner, gift, quantity } = config
  useEffect(() => {
    if (!gift) setCardPreview(false)
  }, [gift])
  const { pack, lot, second, total, lines, edition, units } = quote(config, book),
    current = draft[form]
  const unit = purchaseUnit(config)
  const sachet = draft.loose.sachet
  const [link, setLink] = useState('')
  useEffect(() => {
    setLink('')
  }, [config])
  useEffect(() => {
    const id = location.hash.match(/^#plan=([a-f0-9-]{36})$/)?.[1]
    if (!id) return
    const controller = new AbortController()
    fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/share?id=' + id, { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        const c = configSchema.parse(data)
        quote(c, catalog)
        const d = initial(catalog)
        if (c.card) d.card = c.card
        if (c.form === 'loose') d.loose.sachet = c.sachet
        Object.assign(d, { lot: c.lot, form: c.form, quantity: c.quantity })
        Object.assign(d[c.form], {
          inner: c.inner,
          boxed: !!c.gift,
          box: c.gift || d[c.form].box,
          pair: !!c.pair,
          second: c.second || '',
          independent: !!c.secondArt,
          secondArt: c.secondArt,
        })
        setDraft(d)
        setAmount(String(c.quantity))
        show(c.gift ? 'all' : 'inner')
        tell('已载入分享方案，价格按当前目录重新计算。')
      })
      .catch(() => {
        if (!controller.signal.aborted) tell('方案已失效或批次下架，当前显示默认方案。')
      })
    return () => controller.abort()
  }, [catalog])
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('assamica:repeat-draft')
      if (!raw) return
      const data = JSON.parse(raw) as { config?: unknown; mode?: string }
      sessionStorage.removeItem('assamica:repeat-draft')
      const parsed = configSchema.safeParse(data.config)
      if (!parsed.success) return
      const c = parsed.data
      quote(c, catalog)
      const next = initial(catalog)
      if (c.card) next.card = c.card
      next.form = c.form; next.lot = c.lot; next.quantity = c.quantity
      if (c.form === 'loose') next.loose.sachet = c.sachet
      Object.assign(next[c.form], { inner: c.inner, boxed: !!c.gift, box: c.gift || next[c.form].box, pair: !!c.pair, second: c.second || '', independent: !!c.secondArt, secondArt: c.secondArt })
      setDraft(next); setAmount(String(c.quantity)); show(c.gift ? 'all' : 'inner')
      if (data.mode === 'new-flavor') setContact((prior) => ({ ...prior, inquiry: { ...(prior.inquiry || {}), mode: '开发新茶款', scope: prior.inquiry?.scope || '内外包装', quantity: c.quantity, form: c.form, ...(c.sachet ? { perBox: c.sachet.perBox, grams: c.sachet.grams } : {}) } }))
      tell(data.mode === 'new-flavor' ? '已载入复购规格。新口味会使原报价失效，请补充研发要求。' : '已载入复购规格，价格按当前目录重新计算。')
    } catch { /* ignore an unavailable session draft */ }
  }, [catalog])
  async function share() {
    wait(true)
    try {
      const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      })
      if (!res.ok) throw Error()
      const url =
        location.origin + (process.env.NEXT_PUBLIC_BASE_PATH || '/') + '#plan=' + (await res.json()).id
      setLink(url)
      track('plan_share', { form: config.form })
    } catch {
      report('分享失败，请稍后再试。')
    } finally {
      wait(false)
    }
  }
  const correct = Number.isInteger(+amount) && +amount >= 10 && +amount <= 500
  const pending = specQuestion(config, contact.inquiry)
  const issue = inquiryIssue(config, contact)
  const timing = timingIssue(contact)
  const research = contact.inquiry?.mode === '开发新茶款'
  const hold = !!pending || research || !!timing
  const delivery = useDelivery(config, contact, edition, correct && !latest && !hold)
  const summary = (
    <div className="orderContents">
      {(second ? [lot, second] : [lot]).map((batch, i) => (
        <div key={batch.id}>
          <b>
            {second ? (i ? '第二饼 · ' : '第一饼 · ') : ''}
            {lotRegion(batch)} · {lotVillage(batch)} · {batch.year} 年{batch.process}
          </b>
          <p>
            {batch.id} · {lotSpecies(batch)} · 海拔 {batch.altitude} · 树龄 {batch.age}
          </p>
          <ProductInfo lot={batch} showPaths={false} />
        </div>
      ))}
      <div>
        <b>
          {pack.name} · {pack.grams} g / {pack.unit}
        </b>
        <p>
          {pending
            ? '预览规格 · 净茶需求待核算'
            : [
                boxContents(config),
                '共 ' + units + ' ' + pack.unit,
                '净茶 ' + (units * pack.grams) / 1000 + ' 公斤',
              ]
                .filter(Boolean)
                .join(' · ')}
        </p>
        {second && (
          <p>
            两款各 {quantity} 饼，{config.secondArt ? '分别印制棉纸' : '共用棉纸，需另贴批次标签'}。
          </p>
        )}
      </div>
      <div>
        <b>
          {config.secondArt ? '第一饼' : ''}
          {pack.pack}
        </b>
        <p>{describe(inner)}</p>
      </div>
      {config.secondArt && (
        <div>
          <b>第二饼棉纸</b>
          <p>{describe(config.secondArt)}</p>
        </div>
      )}
      <div>
        <b>{gift ? pack.gift : '不配礼盒'}</b>
        {gift && <p>{describe(gift)}</p>}
      </div>
      {!!config.card?.quantity && (
        <div>
          <b>随盒贺卡 · {themes[config.card.theme].name} · {config.card.quantity} 张/盒</b>
          <p>{config.card.front || '正面寄语'} · {config.card.sign || '品牌落款'} · 卡背寄语已填写</p>
        </div>
      )}
    </div>
  )
  const details = (
    <div className="fees">
      {lines.map((l) => (
        <div key={l.name}>
          <span>
            {l.name}
            <small>
              {money(l.unit)} × {l.count}
            </small>
          </span>
          <b>{money(l.unit * l.count)}</b>
        </div>
      ))}
    </div>
  )
  useEffect(() => {
    let cancelled = false
    let local: Saved[] = []
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || '[]')
      local = data.filter((p: Saved) => configSchema.safeParse(active(p.draft)).success)
    } catch {}
    setSaved(local)
    fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/auth/session', { cache: 'no-store' })
      .then((r) => r.json())
      .then(async (session) => {
        if (!session?.user || cancelled) return
        const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/plans', { cache: 'no-store' })
        if (!response.ok || cancelled) return
        const data = await response.json()
        let plans: Saved[] = Array.isArray(data.plans) ? data.plans : []
        if (local.length) {
          const known = new Set(plans.map((item) => JSON.stringify(item.draft)))
          let migrated = true
          for (const item of local) {
            if (known.has(JSON.stringify(item.draft))) continue
            const savedResponse = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/plans', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft: item.draft }),
            })
            if (!savedResponse.ok) migrated = false
            else known.add(JSON.stringify(item.draft))
          }
          const refreshed = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/plans', { cache: 'no-store' })
          if (refreshed.ok) plans = (await refreshed.json()).plans
          if (migrated) localStorage.removeItem(storageKey)
        }
        setAccountUser(true)
        setSaved(plans)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  useEffect(() => {
    if (modal && !dialog.current?.open) dialog.current?.showModal()
    if (!modal) dialog.current?.close()
  }, [modal])
  async function refresh() {
    const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/catalog', {
      cache: 'no-store',
    })
    if (!response.ok) return
    const next: Catalog = await response.json()
    setModelEnabled(response.headers.get('X-Advisor-Enabled') === '1')
    if (next.edition !== book.edition) setLatest(next)
  }
  useEffect(() => {
    function focus() {
      refresh().catch(() => {})
    }
    window.addEventListener('focus', focus)
    return () => window.removeEventListener('focus', focus)
  }, [book])
  function acceptCatalog() {
    if (!latest?.lots.length) {
      refresh().catch(() => report('暂时无法检查目录，请稍后重试。'))
      return
    }
    const match = latest.lots.find((l) => l.id === draft.lot)
    if (!match || (draft.cake.second && !latest.lots.some((l) => l.id === draft.cake.second))) {
      setDraft({ ...draft, cake: { ...draft.cake, second: '' }, lot: match?.id ?? latest.lots[0].id })
      setStep(0)
      tell('所选批次已下架，请重新核对茶品。包装设计已保留。')
    } else {
      const revised = quote(config, latest).total
      tell('目录已更新。原预估 ' + money(total) + '，当前 ' + money(revised) + '，请重新核对茶品和费用。')
    }
    setBook(latest)
    setLatest(null)
    setModal(null)
    report('')
  }
  const updateMessage = latest && (
    <div className="bookNotice">
      <span>
        {latest.lots.length ? '厂家已更新商品或价格，请重新核对。' : '暂无在售批次，已保留当前设计。'}
      </span>
      <button onClick={acceptCatalog} disabled={busy}>
        {latest.lots.length ? '更新目录' : '重新检查'}
      </button>
    </div>
  )
  // Browser autofill can change the visible value without firing React's
  // onChange, so read those inputs from the DOM before trusting contact state.
  function readContactFields(): Partial<Pick<Contact, 'date' | 'name' | 'address' | 'note'>> {
    const fields: Partial<Pick<Contact, 'date' | 'name' | 'address' | 'note'>> = {}
    panel.current?.querySelectorAll<HTMLInputElement>('input[data-contact]').forEach((el) => {
      const key = el.dataset.contact as 'date' | 'name' | 'address' | 'note' | undefined
      if (key) fields[key] = el.value
    })
    return fields
  }
  function updateNeeds(patch: Needs) {
    const current = { ...contact, ...readContactFields() }
    const previous = guideNeeds ?? {}
    const confirmed = current.inquiry ?? { quantity, form, ...config.sachet }
    const next = { ...previous, ...confirmed, sample: current.sample, ...patch }
    if (!next.sample) {
      delete next.sampleKind
      delete next.reviewDate
    }
    if (next.brand === '无需贴牌') delete next.labelStatus
    if (next.mode !== '开发新茶款') delete next.flavor
    setGuideNeeds(next)
    setContact(syncInquiry(current, previous, next))
    tell('')
  }
  function manualSelection(patch: Needs) {
    if (contact.inquiry) updateNeeds(patch)
    else setGuideNeeds({ ...guideNeeds, ...patch })
  }
  function change(part: Partial<Draft>) {
    const patch: Needs = {}
    if (part.quantity) patch.quantity = part.quantity
    if (part.form) {
      patch.form = part.form
      if (part.form !== form) Object.assign(patch, { perBox: undefined, grams: undefined })
    }
    if (part.lot) {
      const batch = lots.find((l) => l.id === part.lot)
      if (batch) Object.assign(patch, { origin: batch.origin, process: batch.process, year: batch.year })
    }
    if (Object.keys(patch).length) manualSelection(patch)
    setDraft({ ...draft, ...part })
    tell('')
  }
  function design(part: Partial<typeof current>) {
    change({ [form]: { ...current, ...part } })
  }
  function applySet(index: number) {
    if ((inner.background || gift?.background || config.secondArt?.background) &&
      !window.confirm('应用整套主题会替换包装上的自定义背景。保留文字、标志和工艺，继续应用吗？')) return
    setDraft(applyTheme(draft, index))
    setCardPreview(false)
    editSecond(false)
    show('all')
    tell('')
  }
  function setSachet(part: Partial<Sachet>) {
    manualSelection({ form: 'loose', ...part })
    change({ loose: { ...draft.loose, sachet: { ...(sachet ?? defaultSachet), ...part } } })
    if (gift) show('open')
  }
  const sachetPicker = form === 'loose' && (
    <div className="field">
      <div className="two">
        <Select
          label="单包克重"
          values={[...sachetWeights.map((g) => g + ' g'), ...(sachet ? [] : ['100 g'])]}
          value={pack.grams + ' g'}
          onChange={(v) => {
            const grams = sachetWeights.find((g) => v === g + ' g')
            if (grams) setSachet({ grams })
          }}
        />
        {gift && sachet && (
          <Select
            label="每盒包数"
            values={Array.from({ length: maxPerBox }, (_, i) => i + 1 + ' 包')}
            value={sachet.perBox + ' 包'}
            onChange={(v) => setSachet({ perBox: parseInt(v, 10) })}
          />
        )}
      </div>
      <p className="muted" aria-live="polite">
        {pending
          ? '预览规格 · 净茶需求待核算'
          : gift
            ? `每盒净重 ${pack.grams * (sachet?.perBox ?? 1)} g · ${quantity} 盒共 ${units} ${pack.unit}`
            : '不配礼盒，按单包采购'}
        {!pending && ' · 总净重 ' + units * pack.grams + ' g'}
      </p>
    </div>
  )
  function updateLot(
    key: 'process' | 'origin' | 'year' | 'age' | 'altitude' | 'region' | 'village' | 'species',
    value: string,
  ) {
    const keys = ['region', 'village', 'species', 'process', 'origin', 'year', 'altitude', 'age'] as const
    const valueOf = (l: Lot, k: (typeof keys)[number]) =>
      k === 'region'
        ? lotRegion(l)
        : k === 'village'
          ? lotVillage(l)
          : k === 'species'
            ? lotSpecies(l)
            : l[k]
    const score = (l: Lot) =>
      keys.reduce((n, k, i) => n + (valueOf(l, k) === valueOf(lot, k) ? 1 << (7 - i) : 0), 0)
    const match = lots.filter((l) => valueOf(l, key) === value).sort((a, b) => score(b) - score(a))[0]
    if (!match) return
    change({ lot: match.id })
    if (
      keys.some(
        (k) => k !== key && k !== 'age' && k !== 'altitude' && valueOf(match, k) !== valueOf(lot, k),
      )
    )
      tell('已匹配可售批次 ' + match.id + '，请核对产地、年份和工艺。')
  }
  function go(i: number) {
    closeAdvisor()
    setCardPreview(false)
    if (!correct) {
      tell('采购数量需为 10 到 500 之间的整数。')
      return
    }
    editSecond(false)
    if (i === 3 && !configSchema.safeParse(config).success) {
      const badInner = !configSchema.safeParse({
        ...config,
        sachet: undefined,
        gift: null,
        pair: false,
        second: undefined,
        secondArt: undefined,
      }).success
      if (
        !badInner &&
        config.secondArt &&
        !configSchema.safeParse({
          ...config,
          inner: config.secondArt,
          secondArt: undefined,
          gift: null,
          pair: false,
          second: undefined,
        }).success
      ) {
        editSecond(true)
        setStep(2)
        show('inner')
        tell('请检查第二饼标题和落款。')
        return
      }
      setStep(badInner ? 1 : 2)
      show(badInner ? 'inner' : 'box')
      tell('请检查标题和落款。标题不能为空，暂不支持特殊符号。')
      return
    }
    tell('')
    if (i === 3) track('requirement_complete', { form: config.form, quantity })
    setStep(i)
    show(i === 1 || !gift ? 'inner' : i === 2 ? (config.sachet ? 'open' : 'box') : 'all')
    panel.current?.scrollTo(0, 0)
  }
  function count(next: string) {
    setAmount(next)
    if (Number.isInteger(+next) && +next >= 10 && +next <= 500) change({ quantity: +next })
  }
  const quantityPicker = (
    <div className="quantity">
      <div>
        <b>采购数量</b>
        <p className="muted">
          10 {unit}起订 · 满 {fees.threshold} {unit}茶价 {fees.percent / 10} 折
        </p>
      </div>
      <div className="counter">
        <button aria-label="减少数量" disabled={+amount <= 10} onClick={() => count(String(+amount - 1))}>
          <Minus />
        </button>
        <input
          aria-label={'采购' + unit + '数'}
          inputMode="numeric"
          value={amount}
          onChange={(e) => {
            if (/^\d{0,3}$/.test(e.target.value)) count(e.target.value)
          }}
          onBlur={() => {
            if (!correct) setAmount(String(quantity))
          }}
        />
        <span>{unit}</span>
        <button aria-label="增加数量" disabled={+amount >= 500} onClick={() => count(String(+amount + 1))}>
          <Plus />
        </button>
      </div>
    </div>
  )
  async function store(next: Saved[]) {
    track('design_save', { account: accountUser, form: config.form })
    if (accountUser) {
      const added = next.length === saved.length + 1 && !next[0]?.id
      const removed = saved.find((item) => item.id && !next.some((candidate) => candidate.id === item.id))
      try {
        if (added) {
          const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/plans', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft: next[0].draft }),
          })
          const data = await response.json()
          if (!response.ok) throw Error(data.error || '方案保存失败。')
          setSaved([{ ...next[0], id: data.id, time: data.time }, ...saved])
          return
        }
        if (removed) {
          const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/account/plans?id=' + encodeURIComponent(removed.id!), { method: 'DELETE' })
          const data = await response.json()
          if (!response.ok) throw Error(data.error || '方案删除失败。')
        }
        setSaved(next)
      } catch (e) { report(e instanceof Error ? e.message : '方案操作失败，请重试。') }
      return
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setSaved(next)
    } catch {
      report('本地存储空间不足或不可用。请清理旧方案后重试。')
    }
  }
  function check() {
    const fields = readContactFields()
    const synced = { ...contact, ...fields }
    const changed = (['date', 'name', 'address', 'note'] as const).some((key) => synced[key] !== contact[key])
    const current = changed ? synced : contact
    if (changed) setContact(current)
    const currentIssue = inquiryIssue(config, current)
    if (currentIssue) {
      const scroll = () =>
        panel.current?.querySelector('[role=alert], .bookNotice')?.scrollIntoView({ block: 'center' })
      if (currentIssue !== issue) setTimeout(scroll, 0)
      else scroll()
      return
    }
    const parsed = contactSchema.safeParse(current)
    if (parsed.success && correct) {
      tell('')
      report('')
      setModal('email')
      return
    }
    if (!parsed.success) {
      if (!current.name.trim() || !current.address.trim()) {
        tell('请填写联系人及有效的手机号或邮箱。')
      } else {
        const keys = new Set(parsed.error.issues.map((i) => String(i.path[0])))
        tell(
          keys.has('address')
            ? '手机号或邮箱格式不正确，请检查后重试。'
            : keys.has('date')
              ? '期望到货日格式不正确，请重新选择。'
              : keys.has('name')
                ? '联系人限 1–40 个字符，请检查后重试。'
                : keys.has('note')
                  ? '采购备注限 300 字以内，请精简后重试。'
                  : '采购需求信息不完整或有误，请核对后重试。',
        )
      }
    } else {
      tell('采购数量需为 10 到 500 之间的整数。')
    }
  }
  async function submit() {
    if (busy) return
    wait(true)
    report('')
    let attribution: { campaignId?: string; sourceToken?: string; sourceChannel?: string; activityId?: string } | undefined
    try {
      const saved = JSON.parse(sessionStorage.getItem('assamica:attribution') || 'null')
      if (saved && typeof saved === 'object') attribution = {
        campaignId: typeof saved.campaignId === 'string' ? saved.campaignId : undefined,
        sourceToken: typeof saved.sourceToken === 'string' ? saved.sourceToken : undefined,
        sourceChannel: typeof saved.sourceChannel === 'string' ? saved.sourceChannel : undefined,
        activityId: typeof saved.activityId === 'string' ? saved.activityId : undefined,
      }
    } catch {}
    const body = JSON.stringify({
      config,
      contact,
      expectedFen: total,
      edition,
      confirmed: true,
      supplyRevision: delivery.data?.revision,
      estimateDate: delivery.data?.start,
      attribution,
    })
    track('inquiry_submit', { form: config.form, quantity, ...(attribution || {}) })
    if (contact.sample) track('sample_request', { kind: contact.inquiry?.sampleKind || '待确认' })
    if (intent.current.body !== body) intent.current = { key: crypto.randomUUID(), body }
    try {
      const response = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...JSON.parse(body), key: intent.current.key }),
      })
      const data = await response.json()
      if (!response.ok) {
        report(data.error || '暂时无法提交，请重试。')
        if (response.status === 409) {
          delivery.retry()
          await refresh()
        }
      } else {
        done(data)
        track('order_confirm', { form: config.form, quantity })
      }
    } catch {
      report('网络异常，请重试，当前订单不会重复创建。')
    } finally {
      wait(false)
    }
  }
  const field = (
    label: string,
    key: 'date' | 'name' | 'address' | 'note',
    placeholder: string,
    limit: number,
  ) => (
    <label className="field">
      {label}
      <input
        type={key === 'date' ? 'date' : 'text'}
        data-contact={key}
        value={contact[key]}
        maxLength={limit}
        placeholder={placeholder}
        onChange={(e) => {
          setContact({ ...contact, ...readContactFields(), [key]: e.target.value })
          tell('')
        }}
      />
    </label>
  )
  return (
    <main className="studio" data-expanded={expanded}>
      <header>
        <a href="#home" aria-label="返回添茶首页" style={{ textDecoration: 'none' }}>
          <Brand />
        </a>
        <nav aria-label="定制步骤">
          {steps.map((t, i) => (
            <button key={t} aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}>
              <span>{i < step ? <Check /> : String(i + 1).padStart(2, '0')}</span>
              {t}
            </button>
          ))}
        </nav>
        <div className="clientLinks">
          {!accountUser && (
            <a href={sitePath('/login?next=' + encodeURIComponent('/#studio'))}>
              <LogIn />
              邮箱登录
            </a>
          )}
          <button
            onClick={() => {
              report('')
              startTicket(null)
              setModal('customer')
            }}
          >
            <ClipboardList />
            我的订单
          </button>
          <button
            className="plans"
            onClick={() => {
              report('')
              setModal('plans')
            }}
          >
            <Bookmark />
            我的方案{saved.length > 0 && <sup>{saved.length}</sup>}
          </button>
        </div>
      </header>
      <div className="workspace">
        <Preview
          lot={lot}
          second={second}
          focusSecond={!!config.secondArt && (step === 2 || advising) && editingSecond}
          config={config}
          view={view}
          show={show}
          card={draft.card}
          changeCard={(patch) => setDraft((currentDraft) => ({
            ...currentDraft,
            card: { ...currentDraft.card, ...patch },
          }))}
          cardPreview={cardPreview}
          onCardPreviewChange={setCardPreview}
        />
        <aside className="configPane" aria-label="定制选项">
          <DrawerGrip expanded={expanded} set={setExpanded} />
          <div className="panel" id="options" ref={panel}>
            <Advisor
              key={session}
              savedNeeds={guideNeeds}
              open={advising}
              online={modelEnabled}
              book={book}
              draft={draft}
              contact={contact}
              view={view}
              focusSecond={!!config.secondArt && editingSecond}
              stale={!!latest}
              close={closeAdvisor}
              apply={(next) => {
                setGuideNeeds(next.needs)
                setDraft(next.draft)
                setContact(next.contact)
                setAmount(String(next.draft.quantity))
                editSecond(!!next.focusSecond)
                show(next.view)
                tell('')
              }}
            />
            <div hidden={advising} className="content" data-sachets={form === 'loose' && step === 0}>
              <div className="stepHeading">
                <h1>{cardPreview && gift ? '随盒贺卡' : [steps[0], pack.pack + '设计', steps[2], steps[3]][step]}</h1>
                {!cardPreview && (
                  <AdvisorButton
                    onClick={() => {
                      track('advisor_start', { source: 'configurator' })
                      setAdvising(true)
                      refresh().catch(() => {})
                      setExpanded(true)
                      panel.current?.scrollTo(0, 0)
                    }}
                  />
                )}
              </div>
              {cardPreview && gift ? (
                <CardControls
                  apply={() => applySet(draft.card.theme)}
                  card={draft.card}
                  change={(patch) => setDraft((currentDraft) => ({
                    ...currentDraft,
                    card: { ...currentDraft.card, ...patch },
                  }))}
                />
              ) : <>
              {!modal && updateMessage}
              {step === 0 &&
                selection &&
                guideNeeds?.purpose &&
                session === 0 &&
                guideNeeds === selection.needs && (
                  <div className="guideOrigin">
                    {guideNeeds.purpose} · 已带入导购方案，可继续调整
                    {guideNeeds.total && total > Math.round(guideNeeds.total * 100) && (
                      <div>当前超出预算 {money(total - Math.round(guideNeeds.total * 100))}</div>
                    )}
                  </div>
                )}
              {step === 0 && (
                <>
                  <div className="field">
                    茶叶形态
                    <div className="forms">
                      {(['cake', 'loose'] as Form[]).map((f) => (
                        <button
                          key={f}
                          aria-pressed={form === f}
                          onClick={() => {
                            change({ form: f })
                            show(draft[f].boxed ? 'all' : 'inner')
                          }}
                        >
                          <PackIcon cake={f === 'cake'} />
                          <span>
                            {forms[f].name}
                            <small>
                              {f === 'loose' && sachet
                                ? sachet.grams + ' g / 包'
                                : forms[f].grams + ' g / ' + forms[f].unit}
                            </small>
                          </span>
                          {form === f && (
                            <i>
                              <Check />
                            </i>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                  {sachetPicker}
                  <div className="field">
                    制作工艺
                    <Choices
                      items={processes}
                      selected={processes.indexOf(lot.process)}
                      onPick={(i) => updateLot('process', processes[i])}
                    />
                  </div>
                  <div className="two">
                    <Select
                      label="产区"
                      icon={<MapPin />}
                      values={[...new Set(lots.map(lotRegion))]}
                      value={lotRegion(lot)}
                      onChange={(v) => updateLot('region', v)}
                    />
                    <Select
                      label="山头 / 村寨"
                      icon={<Mountain />}
                      values={[...new Set(lots.map(lotVillage))]}
                      value={lotVillage(lot)}
                      onChange={(v) => updateLot('village', v)}
                    />
                  </div>
                  <div className="two">
                    <Select
                      label="原料年份"
                      icon={<CalendarDays />}
                      values={years.map((y) => y + ' 年')}
                      value={lot.year + ' 年'}
                      onChange={(v) => updateLot('year', v.split(' ')[0])}
                    />
                    <Select
                      label="树种"
                      icon={<Sprout />}
                      values={[...new Set(lots.map(lotSpecies))]}
                      value={lotSpecies(lot)}
                      onChange={(v) => updateLot('species', v)}
                    />
                  </div>
                  <Accordion type="single" collapsible className="folds">
                    <Section value="batch" title="海拔与树龄" summary={lot.altitude + ' · ' + lot.age}>
                      <div className="two">
                        <Select
                          label="海拔"
                          icon={<Mountain />}
                          values={[...new Set(lots.map((l) => l.altitude))]}
                          value={lot.altitude}
                          onChange={(v) => updateLot('altitude', v)}
                        />
                        <Select
                          label="树龄"
                          icon={<TreePine />}
                          values={[...new Set(lots.map((l) => l.age))]}
                          value={lot.age}
                          onChange={(v) => updateLot('age', v)}
                        />
                      </div>
                      <div className="muted linked">
                        <Info />
                        {lot.id} · 山头、树种、海拔与树龄按在售批次联动
                      </div>
                    </Section>
                  </Accordion>
                  <ProductInfo lot={lot} onMode={(mode) => updateNeeds({ mode })} />
                  {quantityPicker}
                </>
              )}
              {step === 1 && (
                <Editor
                  applySet={gift ? applySet : undefined}
                  book={book}
                  fee={fees.foil}
                  art={inner}
                  form={form}
                  lot={config.secondArt ? lot : printLot(lot, config)}
                  surface={form}
                  change={(p) => {
                    design({ inner: { ...inner, ...p } })
                    show('inner')
                  }}
                />
              )}
              {step === 2 && (
                <>
                  <div className="field">
                    礼盒类型
                    <Choices
                      items={[
                        '不配礼盒',
                        (config.sachet ? '散茶礼盒' : forms[form].gift) + ' +' + money(fees.gift),
                        ...(form === 'cake' ? ['双饼礼盒 +' + money(fees.doubleGift)] : []),
                      ]}
                      selected={config.pair ? 2 : gift ? 1 : 0}
                      onPick={(i) => {
                        editSecond(false)
                        design({ boxed: !!i, pair: i === 2 })
                        show(!i ? 'inner' : i === 2 || config.sachet ? 'open' : 'box')
                      }}
                    />
                  </div>
                  {sachetPicker}
                  {config.pair && (
                    <div className="field">
                      <label>
                        第二饼茶品
                        <span className="select">
                          <select
                            value={config.second || ''}
                            onChange={(e) => design({ second: e.target.value })}
                          >
                            <option value="">
                              与第一饼相同 · {lot.origin} {lot.year} {lot.process}
                            </option>
                            {lots
                              .filter((l) => l.id !== lot.id)
                              .map((l) => (
                                <option key={l.id} value={l.id}>
                                  {l.origin} {l.year} {l.process} · {money(l.cake)} · {l.id}
                                </option>
                              ))}
                          </select>
                          <ChevronDown />
                        </span>
                      </label>
                      {second && (
                        <small>
                          {second.altitude} · 树龄 {second.age} ·{' '}
                          {config.secondArt ? '分别印制棉纸' : '混装需分贴批次标签'}
                        </small>
                      )}
                      <p className="muted">
                        每盒 2 饼。{quantity} 套共 {units} 饼，折扣按套数计算。
                      </p>
                      <Choices
                        items={['共用棉纸', '独立设计 +' + money(fees.setup)]}
                        selected={config.secondArt ? 1 : 0}
                        onPick={(i) => {
                          design({
                            independent: !!i,
                            secondArt: current.secondArt ?? (i ? { ...inner } : undefined),
                          })
                          editSecond(!!i)
                          show(i ? 'inner' : 'open')
                        }}
                      />
                      {config.secondArt && (
                        <>
                          <p className="muted">第一饼在「单品包装」编辑。独立设计按两面棉纸计制版费。</p>
                          <Choices
                            items={['第二饼棉纸', '礼盒封面']}
                            selected={editingSecond ? 0 : 1}
                            onPick={(i) => {
                              editSecond(!i)
                              show(i ? 'box' : 'inner')
                            }}
                          />
                        </>
                      )}
                    </div>
                  )}
                  {config.secondArt && editingSecond ? (
                    <Editor
                      applySet={applySet}
                      book={book}
                      key="second"
                      fee={fees.foil}
                      art={config.secondArt}
                      form="cake"
                      surface="cake"
                      lot={second ?? lot}
                      change={(p) => {
                        design({ secondArt: { ...config.secondArt!, ...p } })
                        show('inner')
                      }}
                    />
                  ) : gift ? (
                    <>
                      <button
                        className="copy"
                        onClick={() => {
                          design({ box: { ...gift, title: inner.title, sign: inner.sign } })
                          show('box')
                        }}
                      >
                        <Copy />
                        复制单品文案到盒盖
                      </button>
                      <Editor
                        applySet={applySet}
                        book={book}
                        fee={fees.foil}
                        art={gift}
                        form={form}
                        lot={printLot(lot, config)}
                        surface={config.pair ? 'pair' : 'box'}
                        change={(p) => {
                          design({ box: { ...gift, ...p } })
                          show('box')
                        }}
                      />
                    </>
                  ) : (
                    form === 'cake' && (
                      <p className="muted">保留{pack.pack}包装，已扣除礼盒和盒面制版费用。</p>
                    )
                  )}
                </>
              )}
              {step === 3 && (
                <>
                  <Accordion type="single" collapsible className="folds">
                    <Section
                      title={pending ? '预览清单' : research ? '参考清单' : '选配清单'}
                      value="order"
                      summary={
                        config.sachet
                          ? pack.grams +
                            ' g' +
                            (gift ? ' × ' + config.sachet.perBox + ' 包' : '') +
                            ' · ' +
                            quantity +
                            ' ' +
                            unit
                          : lot.origin + ' · ' + lot.year + ' 年' + lot.process + ' · ' + quantity + ' 套'
                      }
                    >
                      {summary}
                    </Section>
                  </Accordion>
                  {quantityPicker}
                  <button
                    className="pdfLink"
                    disabled={makingPdf || !!latest || !correct || hold}
                    onClick={async () => {
                      makePdf(true)
                      try {
                        const res = await fetch(
                          (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/catalog',
                          {
                            cache: 'no-store',
                          },
                        )
                        if (!res.ok) throw Error()
                        const latestBook: Catalog = await res.json()
                        if (latestBook.edition !== book.edition) {
                          setLatest(latestBook)
                          return
                        }
                        await (
                          await import('../lib/estimatePdf')
                        ).downloadEstimate(configSchema.parse(config), latestBook)
                      } catch {
                        tell('报价单生成失败，请检查网络后重试。')
                      } finally {
                        makePdf(false)
                      }
                    }}
                  >
                    <FileDown />
                    {makingPdf ? '正在生成…' : '下载 PDF 报价单'}
                  </button>
                  {pending && (
                    <div className="bookNotice">
                      <span>{pending} 以下为预览值，可返回选茶修改。</span>
                      <button
                        disabled={!correct}
                        onClick={() => updateNeeds({ quantity, form, ...config.sachet })}
                      >
                        确认使用 {quantity}
                        {unit} · {boxContents(config) || pack.name} · {pack.grams}g/{pack.unit}
                      </button>
                    </div>
                  )}
                  <InquiryFields
                    contact={contact}
                    change={updateNeeds}
                    arrival={field('期望到货日', 'date', '', 10)}
                  />
                  {issue && (!pending || issue === timing) && <p role="alert">{issue}</p>}
                  {field('联系人', 'name', '请填写姓名', 40)}
                  {field('手机或邮箱', 'address', '供厂家联系您确认打样', 120)}
                  <Accordion type="single" collapsible className="folds">
                    <Section value="extra" title="采购备注" summary={contact.note ? '已填写备注' : '选填'}>
                      {field('备注', 'note', '其他定制需求', 300)}
                    </Section>
                  </Accordion>
                  <p className="muted">
                    {live
                      ? '提交时会将以上信息发送给厂家。'
                      : '演示模式，请使用测试信息。采购单保存在服务器，不发送邮件。'}
                  </p>
                </>
              )}
              {notice && <p role="alert">{notice}</p>}
              </>}
            </div>
          </div>
          <footer>
            <DeliveryCheck
              status={delivery}
              timing={timing}
              contact={contact}
              needs={guideNeeds}
              total={total}
              disabled={!!latest || !correct || hold}
              onDate={(date) => setContact({ ...contact, ...readContactFields(), date })}
              onSample={(sample) => {
                updateNeeds({ sample })
              }}
              onApply={(patch) => {
                const next = adjust(draft, patch)
                manualSelection({ quantity: next.quantity, ...active(next).sachet })
                setDraft(next)
                setAmount(String(next.quantity))
                editSecond(false)
                show(active(next).gift ? 'open' : 'inner')
                closeAdvisor()
                tell('')
              }}
            />
            <div className="bill">
              <div className="figure">
                <span>预估总价</span>
                <strong aria-live="polite">
                  {latest
                    ? '待更新'
                    : pending
                      ? '待补规格'
                      : research
                        ? '待询价'
                        : correct
                          ? money(total)
                          : '—'}
                </strong>
              </div>
              <button
                aria-label="费用明细"
                onClick={() => setModal('fees')}
                disabled={!!latest || !!pending || research}
              >
                费用明细
                <ChevronUp />
              </button>
            </div>
            <div className="actions">
              {step > 0 && !advising && (
                <button aria-label="上一步" className="back" onClick={() => go(step - 1)}>
                  <ArrowLeft />
                </button>
              )}
              <Button
                size="lg"
                className="primary"
                onClick={() => (advising ? go(3) : step === 3 ? check() : go(step + 1))}
              >
                {advising ? (
                  '核对采购需求'
                ) : step === 3 ? (
                  '预览企业询价单'
                ) : (
                  <>
                    下一步<span>{steps[step + 1]}</span>
                  </>
                )}
                <ArrowRight />
              </Button>
            </div>
          </footer>
        </aside>
      </div>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy || receipt) e.preventDefault()
          else setModal(null)
        }}
        aria-label="方案与采购详情"
      >
        <div className="dialogTitle">
          <h2>
            {modal === 'customer'
              ? '客户中心'
              : modal === 'plans'
                ? '我的方案'
                : modal === 'fees'
                  ? '费用明细'
                  : receipt
                    ? '采购单已保存'
                    : '采购邮件预览'}
          </h2>
          {!receipt && (
            <button aria-label="关闭" className="icon" disabled={busy} onClick={() => setModal(null)}>
              <X />
            </button>
          )}
        </div>
        {modal === 'customer' && <Customer initial={ticket} />}
        {modal === 'plans' && (
          <>
            <section className="decisionSummary" aria-label="企业内部采购决策摘要">
              <h3>企业决策摘要</h3>
              <p><b>{pack.name}</b> · {quantity} {unit} · {research ? '新茶款研发，报价待厂家评估' : money(total)}</p>
              <p>{config.gift ? '含礼盒与品牌包装，可查看 3D 效果。' : '无礼盒版本，适合控制成本或后续改配。'} {config.form === 'cake' && config.pair ? '双饼组合可用于茶品对比。' : ''}</p>
              <ul><li>品牌与包装 {contact.inquiry?.brand || '待确认'} · {contact.inquiry?.scope || '待沟通'}</li><li>交期 {contact.date || '待商定'} · {delivery.data ? deliverySummary(delivery.data, contact.date, !!contact.sample) : '厂家交期待核实'}</li><li>风险 {issue || (research ? '研发配方、茶样、报价和排期待厂家确认' : '无已知阻塞项，仍需厂家确认起订量与最终报价')}</li></ul>
            </section>
            <p className="muted">
              {accountUser
                ? '当前方案会保存到你的账号，可在其他设备登录后继续使用。生成链接会将设计、背景和 Logo 保存到服务器，持链接者 7 天内可查看。'
                : '登录后方案会保存到账号。当前未登录，保存仅存本机。生成链接会将当前设计、背景和 Logo 保存到服务器，持链接者 7 天内可查看。'}
            </p>
            <button
              className="primary"
              disabled={!configSchema.safeParse(config).success}
              onClick={() => store([{ draft, time: new Date().toLocaleString('zh-CN') }, ...saved])}
            >
              <Bookmark />
              保存当前方案
            </button>
            <button
              className="secondary"
              disabled={busy || !configSchema.safeParse(config).success}
              onClick={share}
            >
              生成分享链接
            </button>
            {link && <PlanCode link={link} key={link} />}
            {saved.map(({ draft: d, time }, i) => (
              <div key={i} className="plan">
                <button
                  onClick={() => {
                    const inStock =
                      lots.some((l) => l.id === d.lot) &&
                      (!d.cake.second || lots.some((l) => l.id === d.cake.second))
                    setDraft({ ...d, card: d.card ?? initial().card, ...(!inStock && { cake: { ...d.cake, second: '' }, lot: lots[0].id }) })
                    setAmount(String(d.quantity))
                    setContact(blank)
                    resetAdvisor()
                    setStep(0)
                    show(d[d.form].boxed ? 'all' : 'inner')
                    setModal(null)
                    tell(inStock ? '' : '原批次已下架，已恢复包装设计，请重新选茶。')
                  }}
                >
                  {d[d.form].inner.title} · {active(d).pair ? '双饼礼盒' : forms[d.form].name} ×{' '}
                  {d.quantity} {purchaseUnit(active(d))}
                  <small>
                    {d.form === 'loose' &&
                      d.loose.sachet &&
                      `${d.loose.sachet.grams} g × ${d.loose.boxed ? d.loose.sachet.perBox : 1} 包 · `}
                    {time}　恢复方案
                  </small>
                </button>
                <button
                  aria-label="移除方案"
                  className="icon"
                  onClick={() => store(saved.filter((_, idx) => idx !== i))}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </>
        )}
        {modal === 'fees' && (
          <>
            {details}
            <h3>预估合计　{money(total)}</h3>
            <p className="muted">
              共 {quantity} {unit}，每个定制面收一次制版费。示例价，税运另议，最终以厂家确认为准。
            </p>
          </>
        )}
        {modal === 'email' &&
          (receipt ? (
            <>
              <h3>{receipt.id}</h3>
              <InquirySheet id={receipt.id} sheet={enterpriseSheet(config, contact, quote(config, book))} />
              <section className="ticket">
                <label>
                  订单查询码
                  <input
                    readOnly
                    aria-label="订单查询码"
                    value={receipt.tracking}
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <p className="muted">请保存单号与查询码。持有者可查看进度及管理原稿，请勿转发。</p>
                <button
                  onClick={async (e) => {
                    const b = e.currentTarget
                    try {
                      await navigator.clipboard.writeText(receipt.id + '\n' + receipt.tracking)
                      b.textContent = '已复制'
                    } catch {
                      b.textContent = '请手动复制'
                    }
                  }}
                >
                  <Copy />
                  复制单号与查询码
                </button>
              </section>
              <p>
                {receipt.status === 'preview'
                  ? '采购单及邮件草稿已保存在服务器，未对外发送。'
                  : '已记录采购需求，邮件状态为 ' + receipt.status + '。'}
              </p>
              <button
                className="primary"
                onClick={() => {
                  startTicket({ id: receipt.id, tracking: receipt.tracking })
                  done(null)
                  setContact(blank)
                  resetAdvisor()
                  intent.current = { key: '', body: '' }
                  go(0)
                  setModal('customer')
                }}
              >
                查看进度与上传原稿
              </button>
              {receipt.draft && (
                <a href={'data:message/rfc822;base64,' + receipt.draft} download={receipt.id + '.eml'}>
                  下载邮件草稿与包装校样（.eml）
                </a>
              )}
              <button
                className="primary"
                onClick={() => {
                  setModal(null)
                  done(null)
                  setContact(blank)
                  resetAdvisor()
                  go(0)
                  intent.current = { key: '', body: '' }
                }}
              >
                返回选配
              </button>
            </>
          ) : (
            <>
              {updateMessage}
              <div className="orderReview">
                <div className="reviewTotal">
                  <span>
                    {pack.name} · {quantity} {unit}
                  </span>
                  <strong>{research ? '待询价' : money(total)}</strong>
                </div>
                <p>
                  {contact.name}　{contact.address}
                </p>
                <InquirySheet sheet={enterpriseSheet(config, contact, quote(config, book))} />
                {!research && (
                  <p>
                    {delivery.data
                      ? deliverySummary(delivery.data, contact.date, !!contact.sample)
                      : delivery.error
                        ? '暂时无法测算交期，提交后由厂家确认。'
                        : '正在核对交期…'}
                  </p>
                )}
                {contact.note && <p>备注　{contact.note}</p>}
              </div>
              <Accordion type="single" collapsible className="folds" defaultValue="spec">
                <Section title="茶品与包装" value="spec">
                  {summary}
                </Section>
                {!research && (
                  <Section title="费用明细" value="fees" summary={money(total)}>
                    {details}
                  </Section>
                )}
              </Accordion>
              <p className="muted">
                {contact.inquiry?.scope === '只换外盒'
                  ? '仅附盒面效果校样。'
                  : '附' +
                    pack.pack +
                    (form === 'loose' ? '正面、侧面及背面' : '') +
                    (gift && contact.inquiry?.scope !== '只换内包装' ? '及盒面' : '') +
                    '效果校样。'}
                {live ? '确认后将向厂家提交采购需求与联系方式。' : '演示模式，仅保存采购单及邮件草稿。'}
              </p>
              <button
                className="primary"
                disabled={busy || !!latest || !!issue || (!research && !delivery.data && !delivery.error)}
                onClick={submit}
              >
                <Mail />
                {busy ? '提交中…' : live ? '发送采购单给厂家' : '确认并保存采购单'}
              </button>
            </>
          ))}
        {error && modal !== 'fees' && <p role="alert">{error}</p>}
      </dialog>
    </main>
  )
}
