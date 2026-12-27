import type { ReactNode } from 'react'
import { brandName } from '../lib/brand'
import '@fontsource/ma-shan-zheng/chinese-simplified.css'
import './style.css'
import './theme.css'
export const metadata = {
  title: brandName + ' · 鲜普活茶与企业茶礼定制',
  description: '认识鲜普活茶，根据采购场景与预算选茶，在线预览 3D 包装与企业代工报价。',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
