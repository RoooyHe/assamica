'use client'
import { useState, useRef } from 'react'
import { FileText, Download, Upload } from 'lucide-react'
import { money } from '../lib/catalog'
import { invoiceAvailable, pdfLimit, type InvoiceBook, type Invoice, type InvoiceInfo } from '../lib/invoices'
import s from './Shipping.module.css'
import i from './Invoices.module.css'

const date = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
type Save = (form: FormData) => void
type Access = { id: string; token: string; admin: boolean }
function DownloadButton({
  access,
  num,
  number,
  red = false,
}: {
  access: Access
  num: number
  number: string
  red?: boolean
}) {
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function download() {
    wait(true)
    fail('')
    const path = access.admin ? '/api/admin/orders?id=' + access.id + '&' : '/api/customer?'
    try {
      const r = await fetch(
        (process.env.NEXT_PUBLIC_BASE_PATH || '') + path + 'invoiceFile=' + num + (red ? '&red=1' : ''),
        {
          method: access.admin ? 'GET' : 'POST',
          headers: { 'X-Order': access.id, Authorization: 'Bearer ' + access.token },
          signal: AbortSignal.timeout(45000),
        },
      )
      if (!r.ok || r.headers.get('content-type') !== 'application/pdf') throw Error()
      const url = URL.createObjectURL(await r.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = 'invoice-' + number + '.pdf'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch {
      fail('下载失败，请刷新订单后重试。')
    } finally {
      wait(false)
    }
  }
  return (
    <div className={i.download}>
      <span>
        {red ? '红票' : '票号'} {number}
      </span>
      <button type="button" className={s.link} disabled={busy} onClick={download}>
        <Download />
        {busy ? '下载中…' : red ? '下载红票' : '下载发票'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
function Summary({ book: a }: { book: InvoiceBook }) {
  const left = invoiceAvailable(a)
  return (
    <>
      <div className={s.heading}>
        <FileText />
        <h3>发票管理</h3>
        <strong data-risk={!!a.invoiceExcess}>
          {a.invoiceExcess
            ? '需核对'
            : !a.active
              ? '已终止'
              : a.invoiceReview
                ? '待审核'
                : a.invoiceReady
                  ? '待开票'
                  : a.invoiced
                    ? a.unbilled
                      ? '部分开票'
                      : '已全开'
                    : '未开票'}
        </strong>
      </div>
      <div className={s.numbers}>
        <span>
          已开票<b>{money(a.invoiced)}</b>
        </span>
        <span>
          未开票<b>{money(a.unbilled)}</b>
        </span>
        <span>
          可申请<b>{money(left)}</b>
        </span>
      </div>
      <p className={s.date}>
        按{a.estimated ? '报价' : '成交额'}扣除售后抵减后计算 · 应收 {money(a.due)}
        {a.reservedInvoice > 0 && ' · 申请中 ' + money(a.reservedInvoice)}
      </p>
      {a.invoiceExcess > 0 && (
        <p role="alert">已开和申请中金额超出应收 {money(a.invoiceExcess)}，请核对待处理申请及发票。</p>
      )}
    </>
  )
}
const extraFields = [
  ['address', '注册地址'],
  ['phone', '联系电话'],
  ['bank', '开户银行'],
  ['account', '银行账号'],
] as const
function Apply({
  book,
  save,
  busy,
}: {
  book: InvoiceBook
  save: (form: FormData) => Promise<string>
  busy: boolean
}) {
  const [draft, set] = useState<{ previous: number; info?: InvoiceInfo }>()
  const [buyer, choose] = useState('企业'),
    [error, fail] = useState('')
  const left = invoiceAvailable(book)
  if (!draft)
    return left > 0 ? (
      <button
        type="button"
        className={s.submit}
        disabled={busy}
        onClick={() => {
          const info = book.requests[0]?.info
          choose(info?.buyer ?? '企业')
          set({ previous: book.requests.length, info })
          fail('')
        }}
      >
        申请开票
      </button>
    ) : null
  const info = draft.info
  return (
    <>
      <div className={s.head}>
        <b>填写开票信息</b>
        <button type="button" className={s.link} onClick={() => set(undefined)} disabled={busy}>
          取消填写
        </button>
      </div>
      {book.requests.length !== draft.previous || !left ? (
        <p role="alert">申请列表已更新，请取消填写后重新核对。</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const form = new FormData(e.currentTarget)
            form.set('action', '申请')
            form.set('previous', String(draft.previous))
            if (buyer === '个人') {
              form.set('taxId', '')
              form.set('type', '普通发票')
            }
            const message = await save(form)
            fail(message)
            if (!message) set(undefined)
          }}
        >
          <label>
            开票金额（元）
            <input
              required
              type="number"
              step="0.01"
              inputMode="decimal"
              min="0.01"
              max={(left / 100).toFixed(2)}
              name="amount"
              defaultValue={(left / 100).toFixed(2)}
            />
          </label>
          <div className={i.pair}>
            <label>
              抬头类型
              <select name="buyer" value={buyer} onChange={(e) => choose(e.target.value)}>
                <option>企业</option>
                <option>个人</option>
              </select>
            </label>
            <label>
              发票类型
              <select
                key={buyer}
                name="type"
                disabled={buyer === '个人'}
                defaultValue={buyer === '个人' ? '普通发票' : info?.type}
              >
                <option>普通发票</option>
                <option>专用发票</option>
              </select>
            </label>
          </div>
          <label>
            发票抬头
            <input
              key={buyer}
              name="title"
              maxLength={160}
              required
              placeholder={buyer === '企业' ? '企业全称' : '个人姓名'}
              defaultValue={info?.buyer === buyer ? info.title : ''}
            />
          </label>
          {buyer === '企业' && (
            <>
              <label>
                纳税人识别号
                <input
                  name="taxId"
                  required
                  pattern="[a-zA-Z0-9]{8,32}"
                  maxLength={32}
                  placeholder="企业税号或统一社会信用代码"
                  defaultValue={info?.taxId}
                />
              </label>
              <details className={i.extra}>
                <summary>地址、电话和银行信息（选填）</summary>
                {extraFields.map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      name={key}
                      maxLength={key === 'phone' ? 32 : key === 'account' ? 64 : 160}
                      defaultValue={info?.[key]}
                    />
                  </label>
                ))}
              </details>
            </>
          )}
          <label>
            联系邮箱（选填）
            <input name="email" type="email" maxLength={160} defaultValue={info?.email} />
          </label>
          <small>可分次申请。请核对抬头和金额，厂家上传后可在此下载 PDF。</small>
          {error && <p role="alert">{error}</p>}
          <button className={s.submit} disabled={busy}>
            提交开票申请
          </button>
        </form>
      )}
    </>
  )
}
function UploadInvoice({
  item,
  save,
  busy,
  red,
}: {
  item: Invoice
  save: Save
  busy: boolean
  red: boolean
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [file, pick] = useState<File>(),
    [error, fail] = useState('')
  const label = red ? '红字发票' : '电子发票'
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!file || busy) return
        const form = new FormData(e.currentTarget)
        form.set('action', red ? '冲红' : '开票')
        form.set('num', String(item.num))
        form.set('pdf', file)
        save(form)
      }}
    >
      {red && <p className={s.date}>请在外部完成整票冲红后上传红字发票。登记后原票金额将从已开票中扣除。</p>}
      <label>
        {red ? '红字发票号码' : '发票号码'}
        <input
          name="number"
          required
          minLength={4}
          maxLength={40}
          placeholder="填写票面号码"
          autoComplete="off"
        />
      </label>
      {red && (
        <input
          name="reason"
          required
          placeholder="冲红原因（客户可见）"
          aria-label="冲红原因"
          maxLength={300}
        />
      )}
      <input
        hidden
        ref={picker}
        aria-label={'选择' + label}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          if (!f.size || f.size > pdfLimit || !f.name.toLowerCase().endsWith('.pdf')) {
            fail('请上传不超过 10 MB 的 PDF。')
            pick(undefined)
            return
          }
          pick(f)
          fail('')
        }}
      />
      <button type="button" className={s.addPhoto} disabled={busy} onClick={() => picker.current?.click()}>
        <Upload />
        {file ? '重新选择' : '上传' + label + ' PDF'}
      </button>
      {file && <p className={s.date}>{file.name}</p>}
      <small>请核对票号、抬头及票面金额 {money(item.amount)}。仅限未加密的 PDF，最大 10 MB。</small>
      {error && <p role="alert">{error}</p>}
      <button className={s.submit} disabled={busy || !file}>
        {red ? '确认登记冲红' : '登记并交付发票'}
      </button>
    </form>
  )
}
function Actions({
  item,
  save,
  busy,
  blocked,
  admin,
}: {
  item: Invoice
  save: Save
  busy: boolean
  blocked: boolean
  admin: boolean
}) {
  function act(action: string, reason = '') {
    const f = new FormData()
    f.set('action', action)
    f.set('num', String(item.num))
    if (reason) f.set('reason', reason)
    save(f)
  }
  if (!admin)
    return item.stage === '待审核' ? (
      <button type="button" className={s.link} disabled={busy} onClick={() => act('撤回')}>
        撤回申请
      </button>
    ) : null
  if (item.stage === '已开票')
    return (
      <details className={s.editor}>
        <summary>登记整票冲红</summary>
        <UploadInvoice item={item} red busy={busy} save={save} />
      </details>
    )
  if (item.stage !== '待审核' && item.stage !== '待开票') return null
  return (
    <>
      {item.stage === '待审核' ? (
        <button type="button" className={s.submit} disabled={busy || blocked} onClick={() => act('通过')}>
          审核通过
        </button>
      ) : (
        <UploadInvoice red={false} busy={busy || blocked} item={item} save={save} />
      )}
      <details className={s.editor}>
        <summary>退回开票申请</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            act('退回', String(new FormData(e.currentTarget).get('reason')))
          }}
        >
          <textarea
            aria-label="开票退回原因"
            placeholder="请说明需要修改的内容（客户可见）"
            required
            name="reason"
            maxLength={300}
          />
          <button className={s.submit} disabled={busy}>
            确认退回申请
          </button>
        </form>
      </details>
    </>
  )
}
export default function Invoices({
  book,
  access,
  busy,
  save,
}: {
  book: InvoiceBook
  access: Access
  busy: boolean
  save: (form: FormData) => Promise<string>
}) {
  const [error, fail] = useState('')
  return (
    <section className={s.card}>
      <Summary book={book} />
      {!access.admin && <Apply book={book} save={save} busy={busy} />}
      {error && <p role="alert">{error}</p>}
      {book.requests.map((c) => (
        <article className={s.parcel} key={c.num}>
          <div className={s.head}>
            <b>
              #{c.num} · {c.info.type} · {money(c.amount)}
            </b>
            <strong data-risk={c.stage === '已退回' || c.stage === '已冲红'}>{c.stage}</strong>
          </div>
          <p>{c.info.title}</p>
          <p className={s.date}>
            {date(c.created)} 申请
            {c.reviewed && ' · ' + date(c.reviewed) + ' ' + (c.stage === '已撤回' ? '撤回' : '审核')}
          </p>
          <details className={i.extra} open={access.admin && (c.stage === '待审核' || c.stage === '待开票')}>
            <summary>开票信息 · {c.info.buyer}</summary>
            {([['taxId', '税号'], ...extraFields, ['email', '邮箱']] as const).map(
              ([key, label]) =>
                c.info[key] && (
                  <p key={key}>
                    <small>{label}　</small>
                    {c.info[key]}
                  </p>
                ),
            )}
          </details>
          {c.reason && (
            <p className={s.confirm}>
              {c.stage === '已冲红' ? '冲红' : '退回'}原因 · {c.reason}
            </p>
          )}
          {c.number && (
            <>
              <small>
                {date(c.issued!)} 登记{c.redNumber ? ' · 原票已冲红' : ''}
              </small>
              <DownloadButton access={access} num={c.num} number={c.number} />
            </>
          )}
          {c.redNumber && (
            <>
              <small>{date(c.reversed!)} 冲红</small>
              <DownloadButton access={access} num={c.num} number={c.redNumber} red />
            </>
          )}
          <Actions
            key={c.stage}
            item={c}
            save={async (f) => fail(await save(f))}
            admin={access.admin}
            busy={busy}
            blocked={!!book.invoiceExcess || !book.active}
          />
        </article>
      ))}
    </section>
  )
}
