'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Eye, EyeOff, PlugZap } from 'lucide-react'
import { Button } from '../ui/button'

type Settings = { url: string; model: string; hasKey: boolean; enabled: boolean; revision: number }
type Operation = 'GET' | 'POST' | 'PUT'
const path = (process.env.NEXT_PUBLIC_BASE_PATH || '') + '/api/admin/advisor'

export default function AdvisorSettings({ token }: { token: string }) {
  const [saved, setSaved] = useState<Settings | null>(null)
  const [url, setUrl] = useState(''),
    [model, setModel] = useState(''),
    [key, setKey] = useState('')
  const [clearKey, setClear] = useState(false),
    [visible, show] = useState(false),
    [enabled, setEnabled] = useState(true)
  const [busy, setBusy] = useState<Operation | null>('GET')
  const [message, setMessage] = useState(''),
    [error, setError] = useState('')
  const feedback = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (message || error) feedback.current?.scrollIntoView({ block: 'nearest' })
  }, [message, error])
  function resetStatus() {
    setError('')
    setMessage('')
  }

  async function request(method: Operation, signal?: AbortSignal) {
    resetStatus()
    setBusy(method)
    try {
      const res = await fetch(path, {
        method,
        signal,
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body:
          method === 'GET'
            ? undefined
            : JSON.stringify({ url, model, key, enabled, clearKey, revision: saved?.revision }),
      })
      const data = await res.json()
      if (!res.ok) throw Error(data.error || '操作失败，请重新加载。')
      if (method === 'POST') {
        setMessage(
          '连接成功，模型正确识别了 100 盒采购需求。耗时 ' + data.elapsed + ' ms。本次测试未更改配置。',
        )
        return
      }
      setSaved(data)
      setUrl(data.url)
      setModel(data.model)
      setEnabled(data.enabled || (!data.revision && !data.url && !data.model))
      setKey('')
      setClear(false)
      show(false)
      if (method === 'PUT')
        setMessage(data.enabled ? '配置已保存，采购顾问已启用模型。' : '配置已保存，采购顾问将使用本地规则。')
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : '连接后台失败，请重试。')
    } finally {
      if (!signal?.aborted) setBusy(null)
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    request('GET', controller.signal)
    return () => controller.abort()
  }, [token])

  if (!saved)
    return error ? (
      <>
        <p role="alert">{error}</p>
        <button onClick={() => request('GET')}>重新加载</button>
      </>
    ) : (
      <p className="sub">正在读取模型配置…</p>
    )

  return (
    <form
      className="pricing modelSettings"
      autoComplete="off"
      onChange={resetStatus}
      onSubmit={(e) => {
        e.preventDefault()
        if (!busy) request('PUT')
      }}
    >
      <div className="headRow">
        <h3>模型连接</h3>
        <span className={'sale' + (saved.enabled ? '' : ' off')}>
          {saved.enabled ? '模型已启用' : '本地规则模式'}
        </span>
      </div>
      <p className="sub">
        支持兼容 Chat Completions 的接口。
        {!saved.revision && (saved.url || saved.model) ? '当前使用环境变量，保存后以后台配置为准。' : ''}
      </p>
      <fieldset disabled={!!busy}>
        <label>
          API 地址
          <input
            type="url"
            required={enabled}
            value={url}
            maxLength={1500}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="https://api.example.com/v1"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <small>可填写服务域名、以 /v1 结尾的地址或完整接口路径。远程服务请使用 HTTPS。</small>
        <label>
          模型名称
          <input
            value={model}
            required={enabled}
            maxLength={200}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="填写服务商提供的模型 ID"
            onChange={(e) => setModel(e.target.value)}
          />
        </label>
        <label htmlFor="modelKey">API 密钥</label>
        <div className="modelKey">
          <input
            id="modelKey"
            name="modelKey"
            type={visible ? 'text' : 'password'}
            value={key}
            maxLength={4096}
            disabled={clearKey}
            autoComplete="new-password"
            spellCheck={false}
            autoCapitalize="none"
            placeholder={
              clearKey ? '保存后清除密钥' : saved.hasKey ? '已设置，留空保留原密钥' : '无需鉴权的服务可留空'
            }
            onChange={(e) => setKey(e.target.value)}
          />
          <button
            type="button"
            aria-label={visible ? '隐藏新密钥' : '显示新密钥'}
            disabled={!key}
            onClick={() => show(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {saved.hasKey && (
          <>
            <small>更换接口地址时，请重新填写密钥或选择清除原密钥。</small>
            <label className="modelCheck">
              <input
                type="checkbox"
                checked={clearKey}
                onChange={(e) => {
                  setClear(e.target.checked)
                  setKey('')
                  show(false)
                }}
              />
              清除原密钥
            </label>
          </>
        )}
        <label className="modelCheck">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          保存后启用模型
        </label>
        <small>关闭后保留配置，顾问使用本地规则。模型请求失败时也会自动回退。</small>
      </fieldset>
      <div className="modelActions">
        <Button
          className="secondary"
          variant="outline"
          type="button"
          onClick={() => request('POST')}
          disabled={!!busy}
        >
          <PlugZap />
          {busy === 'POST' ? '正在测试…' : '测试连接'}
        </Button>
        <Button className="primary" disabled={!!busy} type="submit">
          <Check />
          {busy === 'PUT' ? '保存中…' : '保存配置'}
        </Button>
      </div>
      <p className="sub">测试会按当前填写的配置发送一条示例请求，可能产生少量服务费用。</p>
      {(message || error) && <p ref={feedback} role={error ? 'alert' : 'status'}>{error || message}</p>}
    </form>
  )
}
