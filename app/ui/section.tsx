'use client'
import { AccordionItem, AccordionTrigger, AccordionContent } from './accordion'
import type { ReactNode } from 'react'

export function Section({
  value,
  title,
  summary,
  children,
}: {
  value: string
  title: string
  summary?: string
  children: ReactNode
}) {
  return (
    <AccordionItem value={value} className="fold">
      <AccordionTrigger
        onClick={(e) => {
          const item = e.currentTarget.parentElement?.parentElement
          const panel = item?.closest('.panel')
          if (!panel || !item) return
          requestAnimationFrame(() => {
            if (
              item.dataset.state === 'open' &&
              item.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom
            )
              item.scrollIntoView({
                block: 'start',
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
              })
          })
        }}
      >
        <span className="shrink-0">{title}</span>
        {summary && (
          <span className="min-w-0 flex-1 truncate text-right text-xs font-normal text-muted-foreground">
            {summary}
          </span>
        )}
      </AccordionTrigger>
      <AccordionContent className="grid gap-4">{children}</AccordionContent>
    </AccordionItem>
  )
}
