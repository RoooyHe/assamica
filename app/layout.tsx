import type { ReactNode } from 'react'
import { brandName } from '../lib/brand'
import '@fontsource/ma-shan-zheng/chinese-simplified.css'
import './style.css'
import './theme.css'
export const metadata = {
  title: brandName + ' · 普洱茶定制',
  description: '选择茶品，设计棉纸、独立袋和礼盒，实时查看效果与报价。',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
