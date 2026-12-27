import { ChevronDown } from 'lucide-react'
import type { Contact } from '../lib/catalog'
import type { Needs } from '../lib/advisor'
import { modes, scopes, sampleKinds } from '../lib/inquiry'

export default function InquiryFields({ contact, change, arrival }: {
  contact: Contact
  change: (patch: Needs) => void
  arrival: React.ReactNode
}) {
  const q = contact.inquiry
  const choice = (label: string, values: string[], value: string | undefined, pick: (v: string) => void) => (
    <label className="field">
      {label}
      <span className="select">
        <select value={value ?? values[0]} onChange={(event) => pick(event.target.value)}>
          {values.map((v) => <option key={v}>{v}</option>)}
        </select>
        <ChevronDown />
      </span>
    </label>
  )
  return (
    <>
      <div className="two">
        <label className="field">采购用途
          <input value={q?.purpose ?? ''} maxLength={30} placeholder="如企业伴手礼"
            onChange={(e) => change({ purpose: e.target.value || undefined })} />
        </label>
        <label className="field">品牌要求
          <input value={q?.brand ?? ''} maxLength={30} placeholder="如自有品牌、无需贴牌"
            onChange={(e) => change({ brand: e.target.value || undefined })} />
        </label>
      </div>
      <div className="two">
        {choice('定制方式', ['待沟通', ...modes], q?.mode,
          (v) => change({ mode: modes.find((m) => m === v) }))}
        {choice('包装范围', ['待沟通', ...scopes], q?.scope,
          (v) => change({ scope: scopes.find((s) => s === v) }))}
      </div>
      {q?.mode === '开发新茶款' && (
        <label className="field">口味或研发要求
          <input value={q.flavor ?? ''} maxLength={100} placeholder="如花香、低涩，先试饮"
            onChange={(e) => change({ flavor: e.target.value || undefined })} />
          <span className="muted">茶品仅供预览，定样后按实际批次另行建单。</span>
        </label>
      )}
      <div className="two">
        {choice('打样要求', ['待确认', '无需打样', '需打样', ...sampleKinds],
          contact.sample === undefined ? '待确认' : contact.sample ? q?.sampleKind ?? '需打样' : '无需打样',
          (v) => change({ sample: v === '待确认' ? undefined : v !== '无需打样',
            sampleKind: sampleKinds.find((k) => k === v) }))}
        <label className="field">到货城市
          <input value={q?.city ?? ''} maxLength={30} placeholder="待确认"
            onChange={(e) => change({ city: e.target.value || undefined })} />
        </label>
      </div>
      <div className="two">
        {arrival}
        {contact.sample && (
          <label className="field">约定看样日
            <input type="date" value={q?.reviewDate ?? ''}
              onChange={(e) => change({ reviewDate: e.target.value || undefined })} />
          </label>
        )}
      </div>
    </>
  )
}
