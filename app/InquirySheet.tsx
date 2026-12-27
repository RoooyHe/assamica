import type { Sheet } from '../lib/catalog'
import { inquiryDocument } from '../lib/inquiryDocument'
import { FileDown } from 'lucide-react'
import styles from './Inquiry.module.css'

export default function InquirySheet({ sheet, id }: { sheet: Sheet; id?: string }) {
  function download() {
    if (!id) return
    const blob = new Blob([inquiryDocument(id, sheet)], { type: 'text/html;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = id + '-企业询价单.html'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
  return (
    <div className={styles.sheet}>
      <div className={styles.title}><b>企业询价单</b><small>{id ? '提交时 · ' + id : '提交后生成编号'}</small></div>
      {sheet.map(({ title, rows }, i) => (
        <details key={title} open={!id && i < 2}>
          <summary>{title}</summary>
          <dl>{rows.map(([label, value], j) => (
            <div key={j}><dt>{label}</dt><dd>{value}</dd></div>
          ))}</dl>
        </details>
      ))}
      {id && <button type="button" onClick={download}><FileDown size={16} />下载询价单（可打印）</button>}
    </div>
  )
}
