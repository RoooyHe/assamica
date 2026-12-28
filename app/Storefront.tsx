'use client'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  ClipboardCheck,
  Layers,
  PackageOpen,
  CloudSun,
  Leaf,
  Moon,
  Sparkles,
  SunMedium,
  X,
} from 'lucide-react'
import Brand from './Brand'
import ProductInfo from './ProductInfo'
import Configurator from './Configurator'
import { categorySource } from '../lib/product'
import { money, purchaseUnit, materials, type Catalog } from '../lib/catalog'
import { guide, enterprisePlans, occasions, type Brief, type Occasion } from '../lib/guide'
import type { Selection } from '../lib/advisor'
import { d12Selection } from '../lib/d12'
import { useDelivery } from './Delivery'
import { verdict } from '../lib/supply'
import { track } from '../lib/analytics'
import { sitePath } from '../lib/sitePath'
import { Button } from './ui/button'
import SpotlightCard from './SpotlightCard'
import styles from './Storefront.module.css'

const Studio = Configurator
const root = process.env.NEXT_PUBLIC_BASE_PATH || ''
const homeSections = [
  ['home', '首页', '首页'],
  ['ritual', '茶事时间', '茶事'],
  ['product', '认识鲜普', '鲜普'],
  ['seasonal', '药食同源', '药食同源'],
  ['culture', '茶文化与企业', '文化'],
  ['scenes', '采购场景', '采购'],
  ['process', '定制流程', '定制'],
] as const
const heroSlides = [
  {
    id: 'tea',
    eyebrow: '云南普洱 · 鲜普活茶',
    title: '鲜普活茶',
    titleTag: '云南',
    subtitle: '把云南的一杯茶，带上旅途',
    description: '认识西双版纳的茶山，尝一杯鲜普活茶，为下一场相聚挑一份云南茶礼。',
    cta: '了解鲜普活茶',
    target: 'product',
    image: root + '/tea-hero.webp',
    imageAlt: '鲜普活茶棉纸茶饼、松石绿礼盒和茶汤的包装效果示意',
  },
  {
    id: 'seasonal',
    eyebrow: '药食同源 · 节气茶事',
    title: '药食同源',
    titleTag: '节气',
    subtitle: '把一盏茶，放回四时生活',
    description: '从传统饮食文化、节气茶席和待客礼俗出发，聊茶与生活的温和连接。',
    cta: '了解药食同源',
    target: 'seasonal',
    image: root + '/tea-ritual.webp',
    imageAlt: '窗边的茶席上，陶制盖碗正向茶盏中注入茶汤',
  },
] as const
const steps = [
  [Layers, '选茶与规格', '按场景、数量和预算选定茶品，确认每份装量。'],
  [Box, '预览包装', '上传品牌标志，调整配色、标题和工艺，在 3D 中查看效果。'],
  [ClipboardCheck, '提交询价', '核对费用明细，填写联系方式、到货日期和打样要求。'],
  [PackageOpen, '跟进打样', '厂家核价并确认交期。用单号和查询码跟进进度、上传原稿。'],
] as const
const featuredOccasions = occasions.slice(0, 4)
const teaMoments = [
  {
    id: 'morning',
    label: '晨起',
    title: '一口鲜爽，醒来见山',
    description: '清晨的第一泡，让云南山野的香气先抵达鼻尖。适合生茶，也适合一场慢慢开始的会议。',
    detail: '水温 95°C · 轻焙火香 · 3–5 分钟',
    icon: SunMedium,
  },
  {
    id: 'afternoon',
    label: '午后',
    title: '留一盏茶，给下午松口气',
    description: '把工作节奏放慢一点。醇厚的熟茶和一份轻甜茶点，刚好接住午后的困意。',
    detail: '水温 98°C · 木质陈香 · 4–6 分钟',
    icon: CloudSun,
  },
  {
    id: 'evening',
    label: '暮色',
    title: '茶汤落下，话也慢下来',
    description: '暮色里的茶席更适合分享。选一份双饼茶礼，把产区、年份和心意一起带给重要的人。',
    detail: '水温 96°C · 温润回甘 · 5–8 分钟',
    icon: Moon,
  },
] as const

type Props = { live: boolean; catalog: Catalog; advisorOnline: boolean }
type Launch = { hash: string; selection?: Selection; entry?: 'plans' | 'customer' | 'advisor' }

export default function Storefront(props: Props) {
  const [launch, setLaunch] = useState<Launch | null>(null)
  const [scene, setScene] = useState<Occasion | null>(null)
  const [section, setSection] = useState('home')
  const nav = useRef<HTMLDivElement>(null)
  const [heroSlide, setHeroSlide] = useState(0)
  const [heroPaused, setHeroPaused] = useState(false)
  const heroLink = useRef<HTMLAnchorElement>(null)
  const [teaMoment, setTeaMoment] = useState<(typeof teaMoments)[number]>(teaMoments[0])
  const recent = useRef<Launch | null>(null)
  const [catalog, setCatalog] = useState(props.catalog)
  const [advisorOnline, setAdvisorOnline] = useState(props.advisorOnline)
  const origins = [...new Set(catalog.lots.map((l) => l.origin))]
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const sourceToken = params.get('src')
    if (sourceToken) {
      try {
        const prior = JSON.parse(sessionStorage.getItem('assamica:attribution') || '{}')
        sessionStorage.setItem('assamica:attribution', JSON.stringify({
          ...prior,
          sourceToken: sourceToken.slice(0, 120),
          sourceChannel: (params.get('channel') || prior.sourceChannel || '').slice(0, 40),
          firstSeenAt: prior.firstSeenAt || Date.now(),
        }))
      } catch {}
    }
    const refreshCatalog = () => {
      fetch(sitePath('/api/catalog'), { cache: 'no-store' })
        .then((response) => {
          setAdvisorOnline(response.headers.get('X-Advisor-Enabled') === '1')
          return response.ok ? response.json() : null
        })
        .then((next) => {
          if (next?.lots) setCatalog((current) => (next.edition === current.edition ? current : next))
        })
        .catch(() => {})
    }
    refreshCatalog()
    window.addEventListener('focus', refreshCatalog)
    return () => window.removeEventListener('focus', refreshCatalog)
  }, [])
  useEffect(() => {
    track('product_view')
    function navigate() {
      const hash = location.hash
      if (hash.startsWith('#plan=')) setLaunch({ hash })
      else if (hash === '#studio') setLaunch(recent.current ?? { hash })
      else if (hash === '#plans' || hash === '#customer' || hash === '#advisor') {
        setLaunch({
          hash,
          entry: hash === '#plans' ? 'plans' : hash === '#customer' ? 'customer' : 'advisor',
        })
      } else {
        setLaunch(null)
        setSection(hash.slice(1) || 'home')
        return
      }
      setScene(null)
      window.scrollTo(0, 0)
    }
    navigate()
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    if (launch) return
    const sections = homeSections.map(([id]) => document.getElementById(id)!)
    const track = () => {
      const offset = (nav.current?.getBoundingClientRect().bottom ?? 0) + 2
      const current = sections.filter((el) => el.getBoundingClientRect().top <= offset).at(-1)
      setSection(
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
          ? 'process'
          : (current?.id ?? 'home'),
      )
    }
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
    track()
    window.addEventListener('scroll', track, { passive: true })
    window.addEventListener('resize', track)
    return () => {
      window.removeEventListener('scroll', track)
      window.removeEventListener('resize', track)
    }
  }, [launch])
  useEffect(() => {
    if (launch || heroPaused) return
    const timer = window.setInterval(() => {
      if (heroLink.current?.matches(':hover, :focus')) return
      setHeroSlide((current) => (current + 1) % heroSlides.length)
    }, 7000)
    return () => window.clearInterval(timer)
  }, [launch, heroPaused])
  function enter(selection?: Selection) {
    track('design_start', { source: selection ? 'scenario' : 'direct' })
    recent.current = { hash: '#studio', selection }
    setScene(null)
    location.hash = 'studio'
  }
  function chooseScene(next: Occasion) {
    track('scenario_select', { scene: next.id })
    setScene(next)
  }
  function openAdvisor() {
    track('advisor_start', { source: 'storefront' })
    location.hash = 'advisor'
  }
  const activeHero = heroSlides[heroSlide]
  if (launch)
    return (
      <Studio
        key={launch.hash}
        {...props}
        catalog={catalog}
        advisorOnline={advisorOnline}
        entry={launch.entry}
        selection={launch.selection}
      />
    )
  return (
    <div className={styles.home} id="home">
      <div className={styles.bar}>
        <div className={styles.row}>
          <a href="#home" aria-label="添茶首页">
            <Brand />
          </a>
          <div ref={nav} role="navigation" aria-label="首页导航" className={styles.nav}>
            {homeSections.map(([id, label, shortLabel]) => (
              <a key={id} href={'#' + id} aria-label={label} aria-current={section === id ? 'location' : undefined}>
                <span className={styles.fullLabel}>{label}</span>
                <span className={styles.shortLabel}>{shortLabel}</span>
              </a>
            ))}
          </div>
        </div>
      </div>
      <div role="main">
        <section
          className={styles.hero}
          aria-labelledby="headline"
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            event.currentTarget.style.setProperty('--spot-x', `${((event.clientX - rect.left) / rect.width) * 100}%`)
            event.currentTarget.style.setProperty('--spot-y', `${((event.clientY - rect.top) / rect.height) * 100}%`)
          }}
        >
          <div className={styles.heroMedia} aria-hidden="true">
            {heroSlides.map((slide, index) => (
              <Image
                key={slide.id}
                alt={index === heroSlide ? slide.imageAlt : ''}
                src={slide.image}
                fill
                unoptimized
                preload={index === 0}
                className={index === heroSlide ? styles.heroImageActive : styles.heroImage}
              />
            ))}
          </div>
          <div className={styles.row}>
            <div className={styles.heroCopy}>
              <div className={styles.eyebrow}>{activeHero.eyebrow}</div>
              <h1 id="headline">
                {activeHero.title}<span aria-hidden>{activeHero.titleTag}</span>
              </h1>
              <h2 className={styles.heroSubtitle}>{activeHero.subtitle}</h2>
              <p>{activeHero.description}</p>
              <div className={styles.actions}>
                <a
                  ref={heroLink}
                  className={styles.textLink}
                  href={'#' + activeHero.target}
                  onClick={() => track('product_explore', { source: 'hero', topic: activeHero.id })}
                >
                  {activeHero.cta} <ArrowRight />
                </a>
                <button className={styles.primary} onClick={() => chooseScene(occasions[0])}>
                  <Sparkles />
                  智能导购
                </button>
                <button className={styles.outline} onClick={() => enter()}>
                  <Box />
                  定制企业茶礼
                </button>
              </div>
            </div>
          </div>
          <div className={styles.heroControls} role="tablist" aria-label="首页主视觉">
            {heroSlides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={index === heroSlide}
                aria-label={'切换到' + slide.title}
                onClick={() => {
                  setHeroPaused(true)
                  setHeroSlide(index)
                }}
              >
                <span>{String(index + 1).padStart(2, '0')}</span>
                {slide.title}
              </button>
            ))}
          </div>
        </section>
        <section className={styles.ritual} id="ritual" aria-labelledby="ritual-title">
          <div className={styles.row}>
            <div className={styles.ritualIntro}>
              <div className={styles.eyebrow}><Leaf /> 茶事时间</div>
              <h2 id="ritual-title">一杯茶，也有自己的节奏</h2>
              <p>从晨起到暮色，找到适合当下的那一泡。给企业礼赠多一点生活感，也让每一次相聚都有值得记住的香气。</p>
              <div className={styles.ritualFacts} aria-label="鲜普活茶特点">
                <span><b>01</b>云南原料</span>
                <span><b>02</b>按场景选茶</span>
                <span><b>03</b>企业定制</span>
              </div>
            </div>
            <SpotlightCard
              className={`${styles.ritualCard} ${styles[teaMoment.id]}`}
              theme="light"
              spotlightColor="#c79a57"
              spotlightSize={260}
              intensity={0.22}
              borderGlow={0.8}
              proximity={120}
              smoothing={0.24}
              grain={0.05}
            >
              <div className={styles.ritualCardTop}>
                <span>当下茶事</span>
                <span>{teaMoment.detail}</span>
              </div>
              <div className={styles.ritualVisual} aria-hidden="true">
                {teaMoments.map((moment) => (
                  <Image
                    key={moment.id}
                    src={`${root}/tea-ritual-${moment.id}.webp`}
                    alt=""
                    fill
                    unoptimized
                    data-active={moment.id === teaMoment.id}
                  />
                ))}
                <span className={styles.ritualVisualTag}><Leaf /> 鲜普活茶 · 云南</span>
                <span className={styles.ritualVisualLine}>一片茶叶，连着一座山</span>
              </div>
              <div className={styles.ritualCopy} aria-live="polite" aria-atomic="true">
                {teaMoments.map((moment) => (
                  <div key={moment.id} aria-hidden={moment.id !== teaMoment.id}>
                    <span className={styles.ritualLabel}>{moment.label}</span>
                    <h3>{moment.title}</h3>
                    <p>{moment.description}</p>
                  </div>
                ))}
              </div>
              <div className={styles.ritualTabs} role="group" aria-label="选择茶事时间">
                {teaMoments.map((moment) => {
                  const Icon = moment.icon
                  return (
                    <Button
                      key={moment.id}
                      type="button"
                      variant={moment.id === teaMoment.id ? 'default' : 'outline'}
                      size="default"
                      aria-pressed={moment.id === teaMoment.id}
                      onClick={() => setTeaMoment(moment)}
                      className={styles.ritualTab}
                    >
                      <Icon />
                      {moment.label}
                    </Button>
                  )
                })}
              </div>
            </SpotlightCard>
          </div>
        </section>
        <section className={styles.product} id="product">
          <div className={styles.row}>
            <Image
              src={root + '/tea-detail.webp'}
              alt="撬开的紧压茶饼与茶汤示意"
              width={1448}
              height={1086}
              unoptimized
            />
            <div>
              <div className={styles.eyebrow}>认识鲜普</div>
              <h2>一饼茶，如何选？</h2>
              <p>
                普洱茶有生茶和熟茶，也有散茶和紧压茶。这里以棉纸包裹的圆饼展示茶礼，品饮时按茶样说明冲泡。
                <br /><a href={categorySource.url} target="_blank" rel="noopener noreferrer">品类参考 · {categorySource.name} ↗</a>
              </p>
              <details open onToggle={() => track('product_explore', { topic: 'packaging' })}>
                <summary>
                  送礼选单饼，还是双饼？
                  <ChevronDown />
                </summary>
                <p>
                  单饼装入一款 357
                  克茶饼，适合突出一个产区。双饼可以搭配不同批次，选一生一熟，让收礼人对比品饮。
                </p>
              </details>
              <details onToggle={() => track('product_explore', { topic: 'comparison' })}>
                <summary>
                  如何比较不同批次？
                  <ChevronDown />
                </summary>
                <p>
                  当前目录有{origins.slice(0, 4).join('、')}
                  {origins.length > 4 ? '等' : ''}
                  产区可选。先对照生熟工艺、原料年份，再向厂家索取茶样，同样冲泡条件下比较茶香、汤色和口感。
                </p>
              </details>
              <details onToggle={() => track('product_explore', { topic: 'loose-tea' })}>
                <summary>
                  需要一人一泡的小包装？
                  <ChevronDown />
                </summary>
                <p>
                  还可选择散茶代工，按 5、6 或 7 克独立分装，可按包采购或每盒装 1–30
                  包。适合客房、会议和员工茶歇。
                </p>
              </details>
              <button className={styles.textLink} onClick={() => chooseScene(occasions[0])}>
                选一款适合的茶礼 <ArrowRight />
              </button>
            </div>
          </div>
        </section>
        <section className={styles.seasonal} id="seasonal" aria-labelledby="seasonal-title">
          <div className={styles.row}>
            <div className={styles.eyebrow}>节气茶事</div>
            <h2 id="seasonal-title">药食同源</h2>
            <p>“药食同源”说的是一些食材既入传统药膳，也上日常餐桌。山药、莲子、桂圆和红枣，如何做成四季茶点，搭配一盏普洱？</p>
            <div className={styles.grid}>
              <article><h3>春分 · 山药糕</h3><p>山药蒸熟压成小糕，点上少许桂花蜜，配一盏清香的生普。</p></article>
              <article><h3>夏至 · 莲子羹</h3><p>莲子煮到软糯，盛在小瓷碗里。喝过茶，再尝一勺清甜。</p></article>
              <article><h3>秋分 · 桂圆米糕</h3><p>把桂圆肉切碎蒸进米糕，趁温切片，配熟普慢慢品尝。</p></article>
              <article><h3>冬至 · 红枣团子</h3><p>围坐分茶时，端上一碟枣泥馅的糯米团子，让果香伴着茶香。</p></article>
            </div>
          </div>
        </section>
        <section className={styles.culture} id="culture" aria-labelledby="culture-title">
          <div className={styles.row}>
            <div className={styles.cultureIntro}>
              <div className={styles.eyebrow}>企业介绍 · 茶文化 · 云南文旅</div>
              <h2 id="culture-title">让一盏茶成为云南的文化名片</h2>
              <p>云南智善农业科技有限公司从茶园、采摘、加工和压制的一片叶子出发，把茶山、茶艺、产品与企业礼赠连接起来。企业资料页面会按审核后的 PDF 页码和来源展示，避免把示例规格或未核实产地写成承诺。</p>
            </div>
            <div className={styles.cultureGrid}>
              <article><span>01</span><h3>认识智善</h3><p>企业全称、成立与团队研发经历，以企业 PDF 第 1、4、9 页审核后的内容为准。</p></article>
              <article><span>02</span><h3>茶园与工艺</h3><p>用茶园、采摘、加工、压制的流程展示一片鲜叶如何成为茶礼，产地、工艺和批次必须逐项核实。</p></article>
              <article><span>03</span><h3>认识产品与云南茶旅</h3><p>把鲜普活茶、茶马古道、村寨、节气茶席和企业贺卡连接起来，展示真实原料产地和文化背景。</p></article>
            </div>
            <div className={styles.cultureNote}>内容定位为茶文化、地方文化和生活方式传播，不构成医疗建议、诊断或治疗承诺。企业 PDF 资料页、Logo、商标授权、产品标签和文旅来源在厂家审核完成后再公开。</div>
          </div>
        </section>
        <section className={styles.scenes} id="scenes">
          <div className={styles.row}>
            <div className={styles.sectionTitle}>
              <h2>按采购场景选茶</h2>
              <a href="#advisor" onClick={openAdvisor}>
                <Sparkles />
                咨询 AI 采购顾问
                <ArrowRight />
              </a>
            </div>
            <div className={styles.grid}>
              {featuredOccasions.map((s, i) => (
                <button key={s.id} onClick={() => chooseScene(s)} className={styles.tile}>
                  <span
                    className={styles.photo}
                    style={{
                      backgroundImage: 'url(' + root + '/tea-scenes.webp)',
                      backgroundPosition: (i % 2 ? '100%' : '0%') + ' ' + (i > 1 ? '100%' : '0%'),
                    }}
                  />
                  <span className={styles.tileCopy}>
                    <strong>{s.name}</strong>
                    <small>{s.spec}</small>
                  </span>
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          </div>
        </section>
        <section className={styles.process} id="process">
          <div className={styles.row}>
            <div className={styles.sectionTitle}>
              <h2>企业定制流程</h2>
              <button onClick={() => enter()}>
                开始 3D 定制 <ArrowRight />
              </button>
            </div>
            <div className={styles.grid}>
              {steps.map(([Icon, title, desc], i) => (
                <div key={title}>
                  <Icon />
                  <h3>
                    <span>0{i + 1}</span>
                    {title}
                  </h3>
                  <p>{desc}</p>
                </div>
              ))}
            </div>
            <div className={styles.d12Case}>
              <div>
                <span className={styles.caseTag}>D12 演示案例 · 模拟数据</span>
                <h3>500 盒自有品牌茶礼询价</h3>
                <p>预置昆明收货、每盒 10 袋、每袋 5 克和包装样要求。示例会保留资料阶段与来源，正式询价前仍需厂家核实。</p>
              </div>
              <button onClick={() => enter(d12Selection(catalog))}>载入演示案例 <ArrowRight /></button>
            </div>
          </div>
        </section>
      </div>
      <div className={styles.bottom}>
        <div className={styles.row}>
          <Brand />
          <p>产品图片为效果示意，规格、报价及交期以厂家确认为准。</p>
          <a href="#home">返回顶部 ↑</a>
        </div>
      </div>
      {scene && <GuideDialog catalog={catalog} initial={scene} close={() => setScene(null)} enter={enter} />}
    </div>
  )
}

function GuideDialog({
  catalog,
  initial,
  close,
  enter,
}: {
  catalog: Catalog
  initial: Occasion
  close: () => void
  enter: (selection: Selection) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [scene, choose] = useState(initial)
  const [quantity, count] = useState(String(initial.quantity))
  const [budget, price] = useState('')
  const [process, prefer] = useState('')
  const [sample, setSample] = useState(false)
  const [date, setDate] = useState('')
  const [showPlans, setShowPlans] = useState(false)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  const brief: Brief = {
    scene,
    quantity: Number(quantity),
    total: budget ? Number(budget) : undefined,
    process,
    sample,
  }
  const result = guide(catalog, brief)
  const plans = showPlans && result ? enterprisePlans(catalog, brief, result) : []
  const { data: delivery, error } = useDelivery(result?.config, { date, sample }, catalog.edition)
  const unit = scene.id === 'hotel' ? '包' : scene.id === 'team' || scene.id === 'event' || scene.id === 'research' ? '盒' : '套'
  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="guideTitle"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) {
          const rect = dialog.current.getBoundingClientRect()
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            close()
        }
      }}
    >
      <div className={styles.sectionTitle}>
        <h2 id="guideTitle">
          <Sparkles />
          智能导购
        </h2>
        <button onClick={close} aria-label="关闭导购">
          <X />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (result) enter({ ...result.selection, contact: { ...result.selection.contact, date } })
        }}
      >
        <div className={styles.choices} role="group" aria-label="采购场景">
          {occasions.map((s) => (
            <button
              type="button"
              key={s.id}
              aria-pressed={s.id === scene.id}
              onClick={() => {
                choose(s)
                if (quantity === String(scene.quantity)) count(String(s.quantity))
              }}
            >
              {s.name}
            </button>
          ))}
        </div>
        <p>{scene.reason}</p>
        <div className={styles.fields}>
          <label>
            采购数量（{unit}）
            <input
              type="number"
              min="10"
              max="500"
              required
              step="1"
              value={quantity}
              onChange={(e) => count(e.target.value)}
            />
          </label>
          <label>
            总预算（元）
            <input
              type="number"
              min="0.01"
              max="100000000"
              step="0.01"
              placeholder="选填，不限预算"
              value={budget}
              onChange={(e) => price(e.target.value)}
            />
          </label>
        </div>
        <div className={styles.choices} role="group" aria-label="茶品偏好">
          {['', ...new Set(catalog.lots.map((l) => l.process))].map((v) => (
            <button key={v} type="button" aria-pressed={process === v} onClick={() => prefer(v)}>
              {v || '生熟不限'}
            </button>
          ))}
        </div>
        <div className={styles.fields}>
          <label>
            期望到货日
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className={styles.sample}>
            <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} />
            需要先打样
          </label>
        </div>
        <div className={styles.result} aria-live="polite">
          {result ? (
            <>
              <div>
                <b>
                  {result.lot.origin} · {result.lot.year} 年{result.lot.process}
                </b>
                <strong>{result.selection.needs.mode === '开发新茶款' ? '待厂家评估' : money(result.cost)}</strong>
              </div>
              <p>
                {result.config.sachet
                  ? '散茶 ' + result.config.sachet.grams + 'g × ' + result.config.sachet.perBox + ' 包'
                  : '饼茶 357g'}{' '}
                · {result.config.gift ? materials[result.config.gift.material ?? 0] + '礼盒' : '无礼盒'} ·{' '}
                {result.unitPrice}/{purchaseUnit(result.config)}
              </p>
              <ProductInfo lot={result.lot} />
              {result.adjustment && <p>{result.adjustment}</p>}
              {result.over > 0 ? (
                <p className={styles.warning}>
                  备选方案仍超出预算 {money(result.over)}，可调整数量或进入 3D 改配。
                </p>
              ) : (
                <p>
                  <Check />
                  {budget ? '符合预算，' : ''}已匹配该包装下价格最低的在售批次。
                </p>
              )}
              {delivery ? (
                <p className={delivery.late || delivery.issues.length ? styles.warning : undefined}>
                  {delivery.demo && '示例 · '}
                  {verdict(delivery, date)}
                  {delivery.eta && ' · ' + delivery.eta + ' 到货'}
                  {!!delivery.alternatives.length && '，可进入 3D 查看替代方案'}
                </p>
              ) : (
                <p>{error || '正在核对交期…'}</p>
              )}
            </>
          ) : (
            <p role="alert">数量需为 10–500 的整数，预算可留空或填写有效金额。</p>
          )}
        </div>
        <button type="submit" className={styles.primary} disabled={!result}>
          进入 3D 选配器
          <ArrowRight />
        </button>
        <button type="button" className={styles.outline} disabled={!result} onClick={() => setShowPlans(true)}>生成三套企业专属方案</button>
        {!!plans.length && <div className={styles.planGrid} aria-label="企业专属方案"><h3>方案对比</h3>{plans.map((plan) => <article key={plan.label}><strong>{plan.label}</strong><p>{plan.positioning}</p><b>{plan.selection.needs.mode === '开发新茶款' ? '待厂家评估' : money(plan.cost)}</b><small>{plan.config.gift ? '含礼盒' : '无礼盒'} · {plan.config.form === 'cake' && plan.config.pair ? '双饼组合' : plan.config.form === 'cake' ? '单饼' : '独立分装'}</small><button type="button" onClick={() => enter({ ...plan.selection, contact: { ...plan.selection.contact, date } })}>采用此方案 <ArrowRight /></button></article>)}</div>}
        <small>预估含制版费，税运另议。进入选配器后可继续修改。</small>
      </form>
    </dialog>
  )
}
