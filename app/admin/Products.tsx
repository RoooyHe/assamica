'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  PenLine,
  Plus,
  Search,
  Undo2,
  X,
} from 'lucide-react'
import { Button } from '../ui/button'
import {
  type Catalog,
  type Lot,
  defaultCatalog,
  lotSchema,
  money,
  processes,
  regions,
  villages,
  species,
  lotRegion,
  lotVillage,
  lotSpecies,
} from '../../lib/catalog'
import FormField from './FormField'
import './products.css'

type SortKey = 'lot' | 'species' | 'altitude' | 'age' | 'cake' | 'loose' | 'enabled'
type GroupBy = 'origin' | 'region' | 'year' | 'none'
type Sort = { key: SortKey; dir: 1 | -1 } | null

const inFen = (v: string) => Math.round(Number(v) * 100)
const range = (s: string) => s.split(' ')[0].split('–')
const newId = () => 'LOT-' + crypto.randomUUID().slice(0, 8).toUpperCase()

function fresh(from?: Lot): Lot {
  return {
    ...defaultCatalog.lots[0],
    ...(from ?? {}),
    id: newId(),
    origin: from ? from.origin : '',
    year: from ? from.year : new Date().getFullYear(),
    cake: from ? from.cake : 0,
    loose: from ? from.loose : 0,
    // A copy must start disabled, otherwise it collides with the source spec.
    enabled: from ? false : true,
  }
}

function BatchForm({
  row,
  from,
  error,
  onSave,
  onCancel,
}: {
  row: Lot
  from?: string
  error: string
  onSave: (row: Lot) => void
  onCancel: () => void
}) {
  const [err, setErr] = useState('')
  const [low, high] = range(row.altitude)
  const [young, old] = range(row.age)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const v = (k: string) => String(data.get(k)).trim()
        const values = {
          origin: v('origin'),
          process: v('process'),
          year: Number(v('year')),
          low: Number(v('low')),
          high: Number(v('high')),
          young: Number(v('young')),
          old: Number(v('old')),
          cake: inFen(v('cake')),
          loose: inFen(v('loose')),
          factor: Number(v('marketFactor')) || 1,
        }
        const problem =
          values.low > values.high
            ? '最低海拔不能高于最高海拔。'
            : values.young > values.old
              ? '最小树龄不能大于最大树龄。'
              : !/^[\p{L}·]+$/u.test(values.origin)
                ? '产地限 1–6 个字，仅可包含中文、字母或间隔号。'
                : values.cake < 1 || values.loose < 1
                  ? '饼茶与散茶单价均不能低于 ¥0.01。'
                  : values.factor < 0.5 || values.factor > 5
                    ? '山头价格系数须在 0.5 到 5 之间。'
                    : ''
        if (problem) {
          setErr(problem)
          return
        }
        const result = lotSchema.safeParse({
          ...row,
          profile: ['productName', 'description', 'specs', 'source', 'sourceUrl', 'capabilities', 'verified'].some(
            (k) => data.get(k),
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
          origin: values.origin,
          region: v('region'),
          village: v('village'),
          species: v('species'),
          marketFactor: values.factor,
          process: values.process,
          year: values.year,
          altitude: values.low + '–' + values.high + ' m',
          age: values.young + '–' + values.old + ' 年',
          cake: values.cake,
          loose: values.loose,
        })
        if (!result.success) {
          setErr(
            result.error.issues.some((i) => i.path[0] === 'profile')
              ? '请补齐茶款名称、说明、规格和资料出处。公开链接须为 HTTPS，不能包含登录信息。'
              : '请检查产地、年份和价格，区间下限不能超过上限。',
          )
          return
        }
        setErr('')
        onSave(result.data)
      }}
    >
      <p className="sub">
        {row.id}
        {from && ' · 复制自 ' + from}
      </p>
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
      {from && (
        <p className="sub copyHint">复制后的批次默认下架，请调整规格或价格后再上架，避免与在售批次重复。</p>
      )}
      {(err || error) && <p role="alert">{err || error}</p>}
      <div className="dlgBtns">
        <button type="button" className="cancel" onClick={onCancel}>
          取消
        </button>
        <Button className="primary" type="submit">
          <Check />
          保存到草稿
        </Button>
      </div>
    </form>
  )
}

const columns: { key?: SortKey; label: string }[] = [
  { key: 'lot', label: '批次 / 产区·山头' },
  { key: 'species', label: '树种 / 工艺' },
  { key: 'altitude', label: '海拔' },
  { key: 'age', label: '树龄' },
  { key: 'cake', label: '饼茶 / 饼' },
  { key: 'loose', label: '散茶 / 100 g' },
  { key: 'enabled', label: '状态' },
  { label: '操作' },
]

export default function Products({
  book,
  base,
  stage,
  error,
  fail,
}: {
  book: Catalog
  base: Catalog
  stage: (next: Catalog) => boolean
  error: string
  fail: (message: string) => void
}) {
  const { lots } = book
  const [query, search] = useState('')
  const [status, pickStatus] = useState('全部状态')
  const [origin, pickOrigin] = useState('')
  const [region, pickRegion] = useState('')
  const [process, pickProcess] = useState('')
  const [speciesFilter, pickSpecies] = useState('')
  const [year, pickYear] = useState('')
  const [groupBy, setGroupBy] = useState<GroupBy>('origin')
  const [collapsed, fold] = useState<Set<string>>(new Set())
  const [selected, select] = useState<Set<string>>(new Set())
  const [sort, sortBy] = useState<Sort>(null)
  const [editing, edit] = useState<{ row: Lot; from?: string } | null>(null)
  const searchBox = useRef<HTMLInputElement>(null)
  const allBox = useRef<HTMLInputElement>(null)
  const dlg = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (editing) {
      if (!dlg.current?.open) dlg.current?.showModal()
    } else dlg.current?.close()
  }, [editing])
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (!searchBox.current?.offsetParent || document.querySelector('dialog[open]')) return
      e.preventDefault()
      searchBox.current.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const baseLots = useMemo(() => new Map(base.lots.map((l) => [l.id, l])), [base])
  const originOptions = useMemo(() => [...new Set(lots.map((l) => l.origin))], [lots])
  const regionOptions = useMemo(() => [...new Set(lots.map((l) => lotRegion(l)))], [lots])
  const speciesOptions = useMemo(() => [...new Set(lots.map((l) => lotSpecies(l)))], [lots])
  const yearOptions = useMemo(
    () => [...new Set(lots.map((l) => l.year))].sort((a, b) => b - a),
    [lots],
  )
  const filtering = Boolean(
    query.trim() || status !== '全部状态' || origin || region || process || speciesFilter || year,
  )
  const matched = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return lots.filter((l) => {
      if (status === '在售' && !l.enabled) return false
      if (status === '已下架' && l.enabled) return false
      if (origin && l.origin !== origin) return false
      if (region && lotRegion(l) !== region) return false
      if (process && l.process !== process) return false
      if (speciesFilter && lotSpecies(l) !== speciesFilter) return false
      if (year && l.year !== Number(year)) return false
      if (!tokens.length) return true
      const hay = [
        l.origin,
        lotRegion(l),
        lotVillage(l),
        lotSpecies(l),
        l.process,
        l.id,
        l.year,
        l.profile?.name,
        l.profile?.source,
        l.altitude,
        l.age,
      ]
        .join(' ')
        .toLowerCase()
      return tokens.every((t) => hay.includes(t))
    })
  }, [lots, query, status, origin, region, process, speciesFilter, year])
  const sorted = useMemo(() => {
    if (!sort) return matched
    const key = (l: Lot) => {
      switch (sort.key) {
        case 'lot':
          return [lotRegion(l), lotVillage(l), l.year, l.process]
        case 'species':
          return [lotSpecies(l), l.process]
        case 'altitude':
          return range(l.altitude).map(Number)
        case 'age':
          return range(l.age).map(Number)
        case 'cake':
          return [l.cake]
        case 'loose':
          return [l.loose]
        case 'enabled':
          return [Number(l.enabled)]
      }
    }
    return matched.slice().sort((a, b) => {
      const ka = key(a),
        kb = key(b)
      for (let i = 0; i < ka.length; i++) {
        const diff =
          typeof ka[i] === 'string'
            ? String(ka[i]).localeCompare(String(kb[i]), 'zh-Hans-CN')
            : Number(ka[i]) - Number(kb[i])
        if (diff) return diff * sort.dir
      }
      return 0
    })
  }, [matched, sort])

  const groups = useMemo(() => {
    if (groupBy === 'none')
      return [
        {
          key: 'all',
          label: '',
          rows: sorted,
          enabled: sorted.filter((r) => r.enabled).length,
          range: '',
        },
      ]
    const label = (l: Lot) =>
      groupBy === 'origin' ? l.origin : groupBy === 'region' ? lotRegion(l) : String(l.year)
    const order = new Map<string, number>()
    lots.forEach((l, i) => {
      const k = label(l)
      if (!order.has(k)) order.set(k, i)
    })
    const map = new Map<string, Lot[]>()
    for (const l of sorted) {
      const k = label(l)
      const list = map.get(k)
      if (list) list.push(l)
      else map.set(k, [l])
    }
    const entries = [...map.entries()]
    if (groupBy === 'year') entries.sort((a, b) => Number(b[0]) - Number(a[0]))
    else entries.sort((a, b) => (order.get(a[0]) ?? 0) - (order.get(b[0]) ?? 0))
    return entries.map(([key, rows]) => {
      const prices = rows.map((r) => r.cake),
        min = Math.min(...prices),
        max = Math.max(...prices)
      return {
        key,
        label: groupBy === 'year' ? key + ' 年' : key,
        rows,
        enabled: rows.filter((r) => r.enabled).length,
        range: min === max ? money(min) : money(min) + '–' + money(max).slice(1),
      }
    })
  }, [sorted, groupBy, lots])

  // While searching or filtering, show every match regardless of collapsed groups.
  const collapsedNow = filtering ? new Set<string>() : collapsed
  const shownIds = groups
    .filter((g) => groupBy === 'none' || !collapsedNow.has(g.key))
    .flatMap((g) => g.rows.map((l) => l.id))
  const selectedShown = shownIds.filter((id) => selected.has(id))
  const allShown = shownIds.length > 0 && selectedShown.length === shownIds.length
  const someShown = selectedShown.length > 0 && !allShown
  useEffect(() => {
    if (allBox.current) allBox.current.indeterminate = someShown
  }, [someShown])

  const changedIds = useMemo(
    () =>
      new Set(
        lots
          .filter((l) => JSON.stringify(l) !== JSON.stringify(baseLots.get(l.id)))
          .map((l) => l.id),
      ),
    [lots, baseLots],
  )
  const draftCount = changedIds.size

  function commit(next: Lot[]) {
    return stage({ ...book, lots: next })
  }
  function toggle(row: Lot) {
    commit(lots.map((l) => (l.id === row.id ? { ...l, enabled: !l.enabled } : l)))
  }
  function revert(row: Lot) {
    const prev = baseLots.get(row.id)
    if (prev) commit(lots.map((l) => (l.id === row.id ? { ...prev } : l)))
    else commit(lots.filter((l) => l.id !== row.id))
  }
  function bulk(enabled: boolean) {
    const ids = new Set(selectedShown)
    if (!ids.size) return
    const next = lots.map((l) => (ids.has(l.id) && l.enabled !== enabled ? { ...l, enabled } : l))
    if (commit(next)) select(new Set())
  }
  function toggleOne(id: string) {
    select((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function toggleAll() {
    select((prev) => {
      const next = new Set(prev)
      if (allShown) shownIds.forEach((id) => next.delete(id))
      else shownIds.forEach((id) => next.add(id))
      return next
    })
  }
  function toggleGroup(key: string) {
    fold((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  function open(row: Lot, from?: string) {
    fail('')
    edit({ row, from })
  }
  function close() {
    edit(null)
    fail('')
  }
  function upsert(row: Lot) {
    const exists = lots.some((l) => l.id === row.id)
    const next = exists ? lots.map((l) => (l.id === row.id ? row : l)) : [row, ...lots]
    if (!commit(next)) return
    edit(null)
    if (!exists) {
      resetFilters()
      const key =
        groupBy === 'origin' ? row.origin : groupBy === 'region' ? lotRegion(row) : String(row.year)
      fold((prev) => {
        if (!prev.has(key)) return prev
        const next = new Set(prev)
        next.delete(key)
        return next
      })
    }
  }
  function resetFilters() {
    search('')
    pickStatus('全部状态')
    pickOrigin('')
    pickRegion('')
    pickProcess('')
    pickSpecies('')
    pickYear('')
  }
  function priceCell(row: Lot, key: 'cake' | 'loose') {
    const prev = baseLots.get(row.id)
    if (prev && prev[key] !== row[key])
      return (
        <span className="diffVal">
          <s>{money(prev[key])}</s>
          <b>{money(row[key])}</b>
        </span>
      )
    return money(row[key])
  }
  function nextSort(key: SortKey) {
    sortBy((cur) =>
      cur?.key !== key ? { key, dir: 1 } : cur.dir === 1 ? { key, dir: -1 } : null,
    )
  }
  const dialogTitle = !editing
    ? ''
    : editing.from
      ? '复制为新批次'
      : baseLots.has(editing.row.id)
        ? '编辑批次'
        : '新增批次'

  return (
    <div className="products">
      <div className="toolbar">
        <label className="search">
          <Search />
          <input
            ref={searchBox}
            aria-label="搜索批次"
            placeholder="搜索产地、山头或批次编号"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                search('')
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="clearSearch"
              aria-label="清除搜索"
              onClick={() => {
                search('')
                searchBox.current?.focus()
              }}
            >
              <X />
            </button>
          )}
        </label>
        <label className="filter">
          <select aria-label="筛选状态" value={status} onChange={(e) => pickStatus(e.target.value)}>
            <option>全部状态</option>
            <option>在售</option>
            <option>已下架</option>
          </select>
          <ChevronDown />
        </label>
        <label className="filter">
          <select aria-label="筛选产地" value={origin} onChange={(e) => pickOrigin(e.target.value)}>
            <option value="">全部产地</option>
            {originOptions.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label className="filter">
          <select aria-label="筛选产区" value={region} onChange={(e) => pickRegion(e.target.value)}>
            <option value="">全部产区</option>
            {regionOptions.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label className="filter">
          <select aria-label="筛选工艺" value={process} onChange={(e) => pickProcess(e.target.value)}>
            <option value="">全部工艺</option>
            {processes.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label className="filter">
          <select
            aria-label="筛选树种"
            value={speciesFilter}
            onChange={(e) => pickSpecies(e.target.value)}
          >
            <option value="">全部树种</option>
            {speciesOptions.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <label className="filter">
          <select aria-label="筛选年份" value={year} onChange={(e) => pickYear(e.target.value)}>
            <option value="">全部年份</option>
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y} 年
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <button className="secondary" onClick={() => open(fresh())}>
          <Plus />
          新增批次
        </button>
      </div>
      <div className="lotBar">
        <div className="lotStats">
          <span>
            显示 <b>{sorted.length}</b> / {lots.length} 个批次
          </span>
          <span>
            在售 <b>{lots.filter((l) => l.enabled).length}</b>
          </span>
          {draftCount > 0 && (
            <span className="hot">
              草稿改动 <b>{draftCount}</b>
            </span>
          )}
          {shownIds.length > 0 && (
            <button type="button" className="linkBtn" onClick={toggleAll}>
              {allShown ? '取消全选' : '全选'}
            </button>
          )}
          {filtering && (
            <button type="button" className="linkBtn" onClick={resetFilters}>
              清除筛选
            </button>
          )}
        </div>
        <div className="groupPick" role="group" aria-label="分组方式">
          <span>分组</span>
          {(
            [
              ['origin', '产地'],
              ['region', '产区'],
              ['year', '年份'],
              ['none', '不分组'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={groupBy === value}
              onClick={() => setGroupBy(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {/* The table header is clipped on narrow screens, so keep a sort control outside it. */}
      <div className="mobileSort" role="group" aria-label="排序">
        <label className="filter">
          <select
            aria-label="排序字段"
            value={sort?.key ?? ''}
            onChange={(e) => {
              const k = e.target.value as SortKey | ''
              sortBy(k ? { key: k, dir: 1 } : null)
            }}
          >
            <option value="">默认顺序</option>
            {columns.map((col) =>
              col.key ? (
                <option key={col.key} value={col.key}>
                  {col.label}
                </option>
              ) : null,
            )}
          </select>
          <ChevronDown />
        </label>
        <button
          type="button"
          className="sortDir"
          disabled={!sort}
          aria-label={sort?.dir === -1 ? '切换为升序' : '切换为降序'}
          onClick={() =>
            sortBy((cur) => (cur ? { key: cur.key, dir: cur.dir === 1 ? -1 : 1 } : null))
          }
        >
          {sort?.dir === -1 ? <ArrowDown /> : <ArrowUp />}
          {sort?.dir === -1 ? '降序' : '升序'}
        </button>
      </div>
      {selectedShown.length > 0 && (
        <div className="bulkBar" role="region" aria-label="批量操作">
          <span>
            已选 <b>{selectedShown.length}</b> 个批次
          </span>
          <div className="btns">
            <button type="button" onClick={() => bulk(true)}>
              批量上架
            </button>
            <button type="button" onClick={() => bulk(false)}>
              批量下架
            </button>
            <button type="button" onClick={() => select(new Set())}>
              取消选择
            </button>
          </div>
        </div>
      )}
      <div className="scrollTable">
        <table>
          <thead>
            <tr>
              {columns.map((col, i) => {
                if (!col.key) return <th key={col.label}>{col.label}</th>
                const k = col.key
                const active = sort?.key === k
                return (
                  <th
                    key={col.label}
                    aria-sort={
                      active ? (sort!.dir === 1 ? 'ascending' : 'descending') : undefined
                    }
                  >
                    <span className="thInner">
                      {i === 0 && (
                        <input
                          ref={allBox}
                          type="checkbox"
                          aria-label="全选当前列出的批次"
                          checked={allShown}
                          disabled={!shownIds.length}
                          onChange={toggleAll}
                        />
                      )}
                      <button
                        type="button"
                        className="sortBtn"
                        onClick={() => nextSort(k)}
                        title={'按' + col.label + '排序'}
                      >
                        {col.label}
                        {active ? (
                          sort!.dir === 1 ? (
                            <ArrowUp />
                          ) : (
                            <ArrowDown />
                          )
                        ) : (
                          <ArrowUpDown />
                        )}
                      </button>
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          {groups.map((g) => {
            const hidden = groupBy !== 'none' && collapsedNow.has(g.key)
            return (
              <tbody key={g.key}>
                {groupBy !== 'none' && (
                  <tr className="groupRow">
                    <th colSpan={columns.length} scope="colgroup">
                      <button
                        type="button"
                        aria-expanded={!hidden}
                        onClick={() => toggleGroup(g.key)}
                      >
                        <ChevronDown />
                        <span className="groupName">{g.label}</span>
                        <span className="groupCount">{g.rows.length}</span>
                        <span className="groupMeta">
                          在售 {g.enabled} · {g.range}
                        </span>
                      </button>
                    </th>
                  </tr>
                )}
                {!hidden &&
                  g.rows.map((l) => {
                    const prev = baseLots.get(l.id)
                    const changed = changedIds.has(l.id)
                    return (
                      <tr key={l.id} className={changed ? 'changed' : undefined}>
                        <td>
                          <div className="lotCell">
                            <input
                              type="checkbox"
                              aria-label={'选择批次 ' + l.id}
                              checked={selected.has(l.id)}
                              onChange={() => toggleOne(l.id)}
                            />
                            <div>
                              <strong>
                                {lotRegion(l)} · {lotVillage(l)} · {l.year}
                              </strong>
                              {!prev ? (
                                <em className="added">新增</em>
                              ) : (
                                changed && <em>草稿</em>
                              )}
                              <small>
                                {l.id} · {l.profile ? (l.profile.verified ? '已核实' : '待核实') : '示例'}
                              </small>
                              {l.profile && <small>{l.profile.name}</small>}
                            </div>
                          </div>
                        </td>
                        <td>
                          {lotSpecies(l)} · {l.process}
                        </td>
                        <td>{l.altitude}</td>
                        <td>{l.age}</td>
                        <td>{priceCell(l, 'cake')}</td>
                        <td>{priceCell(l, 'loose')}</td>
                        <td>
                          <div className="statusCell">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={l.enabled}
                              aria-label={(l.enabled ? '下架批次 ' : '上架批次 ') + l.id}
                              className={'switch' + (l.enabled ? ' on' : '')}
                              onClick={() => toggle(l)}
                            >
                              <i />
                            </button>
                            <span className="saleTxt">{l.enabled ? '在售' : '已下架'}</span>
                          </div>
                        </td>
                        <td>
                          <div className="btns">
                            <button type="button" onClick={() => open(l)}>
                              <PenLine />
                              编辑
                            </button>
                            <button
                              type="button"
                              title="复制为新批次"
                              aria-label={'复制 ' + l.id + ' 为新批次'}
                              onClick={() => open(fresh(l), l.id)}
                            >
                              <Copy />
                              复制
                            </button>
                            {changed && (
                              <button
                                type="button"
                                title={prev ? '撤销该批次的草稿改动' : '移除新增的草稿批次'}
                                onClick={() => revert(l)}
                              >
                                <Undo2 />
                                {prev ? '撤销' : '移除'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            )
          })}
        </table>
        {!sorted.length && (
          <p className="nothing">
            没有匹配的批次
            {filtering && (
              <button type="button" className="linkBtn" onClick={resetFilters}>
                清除筛选
              </button>
            )}
          </p>
        )}
      </div>
      <dialog
        ref={dlg}
        className="lotDialog"
        aria-label={dialogTitle}
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
      >
        {editing && (
          <>
            <div className="headRow">
              <div>
                <h2>{dialogTitle}</h2>
                <p className="sub">
                  {baseLots.has(editing.row.id)
                    ? '修改先保存到草稿，发布后才会影响客户报价。'
                    : '保存后进入草稿，发布后客户才能在选配器看到。'}
                </p>
              </div>
              <button type="button" aria-label="关闭" onClick={close}>
                <X />
              </button>
            </div>
            <BatchForm
              key={editing.row.id + (editing.from ?? '')}
              row={editing.row}
              from={editing.from}
              error={error}
              onSave={upsert}
              onCancel={close}
            />
          </>
        )}
      </dialog>
    </div>
  )
}
