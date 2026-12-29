import Image from 'next/image'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import { track } from '../lib/analytics'
import styles from './Storefront.module.css'

const root = process.env.NEXT_PUBLIC_BASE_PATH || ''
const slides = [
  {
    id: 'tea', number: '壹', label: '鲜普活茶', image: 'tea-hero.webp',
    alt: '山间晨雾中，茶饼、松石绿礼盒和一盏鲜普活茶',
  },
  {
    id: 'history', number: '贰', label: '普洱茶文化', image: 'ancient.webp',
    alt: '一队马帮从松下的山道经过',
    title: ['一叶千年', '岁月生香'],
    question: '普洱茶为何要压成饼？',
    answer: '山路漫长，马背上的地方有限。把松散的茶叶蒸软、压紧，就能一饼饼叠起来，装得多，也好捆扎。再看一筒传统的七子饼茶，七片圆茶叠在一起，外裹笋壳，再用竹篾扎牢。今天拆开一筒茶，还能看见当年赶路的巧思。',
    target: 'culture', link: '走近普洱茶文化',
  },
  {
    id: 'seasonal', number: '叁', label: '药食同源', image: 'tea-table.webp',
    alt: '晨光里的白瓷茶盏、茶叶与线装古籍',
    title: ['一盏清茶', '四时有养'],
    question: '本草书里为何有茶？',
    answer: '一片茶叶，古人曾用它入药，也拿它做食材、煮茶汤。清代赵学敏在《本草纲目拾遗》中专列“普洱茶”一条，用“清香独绝”来分辨普洱与别的饼茶。取同一款鲜普活茶，一杯热泡，一杯冷萃。放下杯子，哪一杯的香气还留在口中？',
    target: 'seasonal', link: '了解药食同源',
  },
  {
    id: 'yunnan', number: '肆', label: '云南名片', image: 'tea-yunnan.webp',
    alt: '云南茶山间的树木与传统村寨',
    title: ['一叶云南', '香飘世界'],
    question: '景迈山的茶为何长在林下？',
    answer: '云南大叶茶耐阴，喜温湿。景迈山的布朗族、傣族等世代在林间种茶，特意留下高大的乔木为茶树遮阴。走进古茶林，抬头是树冠，平视是茶树，低头还有一层草本植物。',
    target: 'culture', link: '了解云南茶旅',
  },
]

export default function HeroCarousel({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState(0)
  const [manual, setManual] = useState(false)
  const [reading, setReading] = useState(false)
  const hero = useRef<HTMLElement>(null)
  const press = useRef<{ x: number; y: number } | null>(null)
  const controls = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (manual || reading) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const timer = window.setInterval(() => {
      if (motion.matches || document.hidden || press.current ||
        hero.current?.querySelector('a:hover, button:hover, :focus-within')) return
      setCurrent((index) => (index + 1) % slides.length)
    }, 7000)
    return () => window.clearInterval(timer)
  }, [manual, reading])

  function select(index: number) {
    // On small screens the expanded story can push the controls below the fold.
    if (reading && hero.current && hero.current.getBoundingClientRect().top < 0) {
      hero.current.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    setManual(true)
    setReading(false)
    const next = (index + slides.length) % slides.length
    setCurrent(next)
    return next
  }

  return (
    <section
      ref={hero}
      className={styles.hero}
      aria-label="鲜普活茶与云南茶事"
      aria-roledescription="轮播"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && reading) {
          hero.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus()
          setReading(false)
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const next = select(current + (event.key === 'ArrowLeft' ? -1 : 1))
        controls.current?.querySelectorAll('button')[next].focus({ preventScroll: true })
      }}
    >
      <div
        className={styles.heroStage}
        data-reading={reading}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          event.currentTarget.style.setProperty('--spot-x', `${((event.clientX - rect.left) / rect.width) * 100}%`)
          event.currentTarget.style.setProperty('--spot-y', `${((event.clientY - rect.top) / rect.height) * 100}%`)
        }}
        onPointerDown={(event) => {
          if (reading || !event.isPrimary || event.button !== 0 || (event.target as Element).closest('button, a')) return
          press.current = { x: event.clientX, y: event.clientY }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerCancel={() => { press.current = null }}
        onLostPointerCapture={() => { press.current = null }}
        onPointerUp={(event) => {
          if (!press.current || !event.isPrimary) return
          const dx = event.clientX - press.current.x
          const dy = event.clientY - press.current.y
          press.current = null
          if (Math.abs(dx) > Math.max(35, 1.3 * Math.abs(dy))) select(current + (dx < 0 ? 1 : -1))
        }}
      >
        {slides.map((slide, index) => {
          const active = index === current
          const expanded = active && reading
          return (
            <div
              key={slide.id}
              className={styles.heroSlide}
              role="group"
              aria-roledescription="幻灯片"
              aria-label={`${index + 1} / ${slides.length} · ${slide.label}`}
              aria-hidden={!active}
              inert={!active}
              data-topic={slide.id}
            >
              <div className={styles.heroMedia}>
                <Image src={root + '/' + slide.image} alt={slide.alt} fill unoptimized preload={index === 0} draggable={false} />
                {slide.id !== 'seasonal' && <i className={styles.mist} />}
                {(slide.id === 'tea' || slide.id === 'seasonal') && <i className={styles.steam} />}
              </div>
              {!slide.title ? children : (
                <>
                  <div className={styles.story}>
                    <div className={styles.storyTitle}>
                      <div className={styles.topic}>{slide.label}</div>
                      <h2>{slide.title.map((line) => <span key={line}>{line}</span>)}</h2>
                      <small aria-hidden>添茶</small>
                    </div>
                    <button
                      type="button"
                      className={styles.question}
                      aria-expanded={expanded}
                      aria-controls={'story-' + slide.id}
                      onClick={() => setReading(!reading)}
                    >
                      {slide.question} <Plus aria-hidden />
                    </button>
                  </div>
                  <div id={'story-' + slide.id} className={styles.answer} hidden={!expanded}>
                    <p>{slide.answer}</p>
                    <a
                      className={styles.textLink}
                      href={'#' + slide.target}
                      onClick={() => track('product_explore', { source: 'hero', topic: slide.id })}
                    >
                      {slide.link} <ArrowRight />
                    </a>
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
      <div ref={controls} className={styles.heroControls} role="group" aria-label="切换主视觉">
        {slides.map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            aria-pressed={index === current}
            aria-label={'切换到' + slide.label}
            title={slide.label}
            onClick={() => select(index)}
          >
            {slide.number}
          </button>
        ))}
      </div>
    </section>
  )
}
