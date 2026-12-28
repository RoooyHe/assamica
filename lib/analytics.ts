import { sitePath } from './sitePath'

export const funnelEvents = [
  'product_view', 'product_explore', 'scenario_select', 'advisor_start',
  'requirement_complete', 'design_start', 'design_save', 'plan_share',
  'inquiry_submit', 'sample_request', 'order_confirm',
] as const

export type FunnelEvent = (typeof funnelEvents)[number]

function sessionId() {
  if (typeof window === 'undefined') return ''
  const key = 'assamica:analytics-session'
  const existing = window.sessionStorage.getItem(key)
  if (existing) return existing
  const next = crypto.randomUUID()
  window.sessionStorage.setItem(key, next)
  return next
}

/** Fire-and-forget first-party funnel telemetry without sending buyer PII. */
export function track(event: FunnelEvent, data: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return
  const body = JSON.stringify({ event, sessionId: sessionId(), data })
  void fetch(sitePath('/api/analytics'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {})
}
