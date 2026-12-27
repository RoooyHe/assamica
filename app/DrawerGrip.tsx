'use client'
import { useRef } from 'react'
export default function DrawerGrip({
  expanded,
  set,
}: {
  expanded: boolean
  set: (value: boolean) => void
}) {
  const start = useRef<number | null>(null)
  const dragged = useRef(false)
  return (
    <button
      type="button"
      className="drawerGrip"
      aria-controls="options"
      aria-expanded={expanded}
      aria-label={expanded ? '收起选配面板' : '展开选配面板'}
      onPointerDown={(e) => {
        start.current = e.clientY
        dragged.current = false
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerUp={(e) => {
        if (start.current !== null && Math.abs(start.current - e.clientY) > 22) {
          dragged.current = true
          set(e.clientY < start.current)
        }
        start.current = null
      }}
      onClick={(e) => {
        if (!dragged.current || !e.detail) set(!expanded)
        dragged.current = false
      }}
    >
      <span />
    </button>
  )
}
