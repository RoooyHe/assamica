import { useState } from 'react'
import { inactive, mailLabels, type Detail, type Review } from '../../lib/followup'
export type Decision = Pick<Review, 'reason' | 'decision' | 'sample'>
export function Approval({
  order,
  busy,
  save,
}: {
  order: Detail
  busy: boolean
  save: (item: Decision) => void
}) {
  const [sample, setSample] = useState(''),
    [reason, setReason] = useState('')
  const last = order.reviews[0]
  function decide(decision: Review['decision']) {
    save({ decision, sample: last?.decision === '待审批' ? last.sample : sample, reason })
  }
  return (
    <details className="approval" open={!!last}>
      <summary>打样审批　{last?.decision ?? '未送审'}</summary>
      {!inactive(order.state) && last?.decision !== '已通过' && (
        <>
          <p className="sub">
            {order.status === 'preview' ? '演示单仅记录审批。' : '启用发信时，审批状态将通知厂家。'}
            审批说明仅供内部查看。
          </p>
          {last?.decision === '待审批' ? (
            <b>样品 {last.sample}</b>
          ) : (
            <label>
              样品编号
              <input
                disabled={busy}
                maxLength={48}
                placeholder="如 YP-001"
                value={sample}
                onChange={(e) => setSample(e.target.value)}
              />
            </label>
          )}
          <label>
            审批说明
            <textarea
              disabled={busy}
              rows={2}
              maxLength={400}
              placeholder="退回修改时必填"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {last?.decision === '待审批' ? (
            <div className="btns">
              <button disabled={busy || !reason.trim()} onClick={() => decide('需修改')}>
                退回修改
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('确认通过本次打样？通过后将结束审批。')) decide('已通过')
                }}
              >
                通过打样
              </button>
            </div>
          ) : (
            <button className="primary" disabled={busy || !sample.trim()} onClick={() => decide('待审批')}>
              {last ? '重新送审' : '提交打样审批'}
            </button>
          )}
        </>
      )}
      {order.reviews.length > 0 && (
        <div className="timeline">
          {order.reviews.map((r) => (
            <div key={r.seq}>
              <b>
                {r.sample} · {r.decision}
              </b>
              <small>
                {new Date(r.created).toLocaleString('zh-CN')} ·{' '}
                {r.status === 'preview' ? '未发信' : mailLabels[r.status]}
              </small>
              <p>{r.reason}</p>
            </div>
          ))}
        </div>
      )}
    </details>
  )
}
