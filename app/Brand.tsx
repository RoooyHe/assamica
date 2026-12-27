import { brandName } from '../lib/brand'

export default function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 42 42" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="21" cy="21" r="19" />
        <path d="M3 26 15 13 33 35M5 30l10-11 15 19M10 34l5-8 10 13M20 19l7-9 13 16M22 23l5-6 11 14M26 27l1-3 8 10" />
      </svg>
      {brandName}
    </div>
  )
}
