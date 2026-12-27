'use client'
import { Approval, type Decision } from './Approval'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Search, RotateCw, X, Download, Check, ChevronRight } from 'lucide-react'
import { type OrderPage, type State, type Detail, states, mailLabels } from '../../lib/followup'
import { slotNames, type Original } from '../../lib/customer'
import { money } from '../../lib/catalog'
import './orders.css'

function time(n: number) {
  return new Date(n).toLocaleString('zh-CN', {
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
export default function Orders({ token }: { token: string }) {
  const [query, search] = useState(''),
    [filter, select] = useState(''),
    [page, go] = useState(1)
  const [data, show] = useState<OrderPage | null>(null),
    [refresh, reload] = useState(0)
  const [order, view] = useState<Detail | null>(null),
    [edit, setState] = useState<State>('待跟进')
  const [memo, write] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [notice, note] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  async function request(path: string, options: RequestInit = {}) {
    const res = await fetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/admin/orders' + path, {
      ...options,
      cache: 'no-store',
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    if (!res.ok) throw Error((await res.json()).error || '无法读取订单。')
    return res
  }
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await request(
          '?' + new URLSearchParams({ q: query, state: filter, page: String(page) }),
          { signal: controller.signal },
        )
        const result = await res.json()
        if (!controller.signal.aborted) {
          if (!result.rows.length && page > 1) go(1)
          else show(result)
        }
      } catch (e) {
        if (!controller.signal.aborted) fail(String(e))
      }
    }, 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, filter, page, refresh])
  useEffect(() => {
    if (order) dialog.current?.showModal()
    else dialog.current?.close()
  }, [!!order])
  async function run(action: () => Promise<void>) {
    wait(true)
    fail('')
    note('')
    try {
      await action()
    } catch (e) {
      fail(e instanceof Error ? e.message : '网络异常，请稍后重试。')
    } finally {
      wait(false)
    }
  }
  function inspect(id: string) {
    run(async () => {
      const row = await (await request('?id=' + encodeURIComponent(id))).json()
      view(row)
      setState(row.state)
      write('')
    })
  }
  function decide(item: Decision) {
    if (!order) return
    run(async () => {
      const response = await request('?review=1', {
        method: 'PATCH',
        body: JSON.stringify({ id: order.id, seq: order.reviews[0]?.seq ?? 0, ...item }),
      })
      const result = await response.json()
      view(result.order)
      reload((v) => v + 1)
      note('审批记录已保存。')
    })
  }
  function save() {
    if (!order) return
    run(async () => {
      const response = await request('', {
        method: 'PATCH',
        body: JSON.stringify({ id: order.id, revision: order.revision, state: edit, memo }),
      })
      const result = await response.json()
      view(result.order)
      write('')
      reload((x) => x + 1)
      note('跟进记录已保存。')
    })
  }
  function download(original?: Original) {
    if (!order) return
    run(async () => {
      const response = await request(
        '?id=' +
          encodeURIComponent(order.id) +
          (original ? '&original=' + original.slot + '&version=' + original.version : '&download=1'),
      )
      const url = URL.createObjectURL(await response.blob()),
        a = document.createElement('a')
      a.href = url
      a.download =
        order.id + (original ? '-' + original.slot + '-v' + original.version + '.' + original.ext : '.eml')
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    })
  }
  function close() {
    if (!busy) {
      view(null)
      fail('')
      note('')
    }
  }
  return (
    <div className="orders">
      <div className="toolbar">
        <label className="search">
          <Search />
          <input
            aria-label="搜索采购单"
            placeholder="单号、采购人、产地或批次"
            value={query}
            maxLength={80}
            onChange={(e) => {
              search(e.target.value)
              go(1)
            }}
          />
        </label>
        <label className="filter">
          <select
            aria-label="跟进状态筛选"
            value={filter}
            onChange={(e) => {
              select(e.target.value)
              go(1)
            }}
          >
            <option value="">全部状态</option>
            {states.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <button
          className="secondary"
          onClick={() => {
            fail('')
            reload((n) => n + 1)
          }}
        >
          <RotateCw />
          刷新
        </button>
      </div>
      {!order && error && <p role="alert">{error}</p>}
      <div className="queue">
        <div className="orderRow queueTitle">
          {['采购单 / 提交时间', '采购人', '定制内容', '预估金额', '邮件', '跟进状态', ''].map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
        {data?.rows.map((row) => (
          <button className="orderRow" key={row.id} disabled={busy} onClick={() => inspect(row.id)}>
            <span className="orderNo">
              {row.id}
              <small>{time(row.created)}</small>
            </span>
            <span>{row.name}</span>
            <span>
              {row.origin} · {row.year} {row.process}
              <small>
                {row.form}
                {row.grams && ' ' + row.grams + ' g/包'} · {row.pack} · {row.quantity}{' '}
                {row.grams ? (row.pack === '无盒' ? '包' : '盒') : '套'}
                {row.approval && ' · 打样' + row.approval}
                {row.originalCount > 0 && ' · 原稿 ' + row.originalCount + ' 份'}
              </small>
            </span>
            <b>{money(row.total)}</b>
            <span className="mailState">{mailLabels[row.status] ?? row.status}</span>
            <span className={'stageTag phase' + states.indexOf(row.state)}>{row.state}</span>
            <ChevronRight />
          </button>
        ))}
        {!data?.rows.length && <p className="nothing">{data ? '没有匹配的采购单' : '正在加载…'}</p>}
      </div>
      {data && (
        <div className="pages">
          共 {data.total} 单
          <button disabled={page <= 1} onClick={() => go(page - 1)}>
            上一页
          </button>{' '}
          {page} / {Math.max(1, Math.ceil(data.total / 20))}
          <button disabled={data.total <= page * 20} onClick={() => go(page + 1)}>
            下一页
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label="采购单详情"
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
      >
        {order && (
          <>
            <div className="headRow">
              <div>
                <h2>{order.id}</h2>
                <p className="sub">
                  {time(order.created)} · 目录 {order.edition} · {mailLabels[order.status] ?? order.status}
                </p>
              </div>
              <button aria-label="关闭订单" onClick={close} disabled={busy}>
                <X />
              </button>
            </div>
            <div className="orderColumns">
              <div>
                <div className="proofs">
                  {order.images.map((url, i) => (
                    <a
                      href={url}
                      key={i}
                      download={order.id + ['-inner.jpg', '-box.jpg', '-second.jpg'][i]}
                    >
                      <img
                        alt={
                          [order.images.length === 3 ? '第一饼校样' : '单品校样', '盒面校样', '第二饼校样'][
                            i
                          ]
                        }
                        src={url}
                      />
                      <span>
                        <Download />
                        {
                          [order.images.length === 3 ? '第一饼校样' : '单品校样', '盒面校样', '第二饼校样'][
                            i
                          ]
                        }
                      </span>
                    </a>
                  ))}
                </div>
                {order.originals.length > 0 && (
                  <div className="sources">
                    <h3>客户印刷原稿</h3>
                    <p className="sub">原文件未经修改，请核对版本、尺寸和印刷适用性。</p>
                    {order.originals.map((o) => (
                      <button key={o.slot} disabled={busy} onClick={() => download(o)}>
                        <Download />
                        {slotNames[o.slot]} · v{o.version} · {o.width} × {o.height} · {o.ext.toUpperCase()}
                      </button>
                    ))}
                  </div>
                )}
                <pre>{order.body}</pre>
                <button className="secondary" disabled={busy} onClick={() => download()}>
                  <Download />
                  下载采购邮件草稿
                </button>
              </div>
              <div className="activity">
                <Approval order={order} key={order.reviews.length} busy={busy} save={decide} />
                {error && <p role="alert">{error}</p>}
                {notice && <p role="status">{notice}</p>}
                <h3>订单跟进</h3>
                <div className="statusPicker">
                  {states.map((state) => (
                    <button
                      key={state}
                      aria-pressed={edit === state}
                      onClick={() => setState(state)}
                      disabled={busy}
                    >
                      {state}
                    </button>
                  ))}
                </div>
                <label>
                  内部备注
                  <textarea
                    placeholder="记录打样、报价或客户反馈"
                    rows={3}
                    maxLength={500}
                    value={memo}
                    disabled={busy}
                    onChange={(e) => write(e.target.value)}
                  />
                </label>
                <button
                  className="primary"
                  disabled={busy || (!memo.trim() && edit === order.state)}
                  onClick={save}
                >
                  <Check />
                  保存跟进
                </button>
                <p className="sub">仅供厂家查看，保存不会发送邮件。</p>

                <div className="timeline">
                  {order.history.map((log) => (
                    <div key={log.revision}>
                      <b>{log.state}</b>
                      <small>{time(log.updated)}</small>
                      <p>{log.memo}</p>
                    </div>
                  ))}
                  <div>
                    <b>收到采购单</b>
                    <small>{time(order.created)}</small>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </dialog>
    </div>
  )
}
