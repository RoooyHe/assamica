import type { Lot } from '../lib/catalog'
import { product, categorySource } from '../lib/product'
import styles from './Inquiry.module.css'

export default function ProductInfo({ lot }: { lot: Lot }) {
  const item = product(lot)
  return (
    <details className={styles.product}>
      <summary>{item.name} · {item.status}　查看出处</summary>
      <p>{lot.id} · {item.description}</p>
      <p><b>现有规格</b>　{item.specs}</p>
      <p><b>可咨询</b>　分装、品牌包装、茶款研发与打样</p>
      <p><b>待确认</b>　实际供量、起订量、交期与成交价</p>
      <p><b>批次资料</b>　{item.url
        ? <a href={item.url} target="_blank" rel="noopener noreferrer">{item.source} ↗</a>
        : item.source}</p>
      <p>品类参考 · <a href={categorySource.url} target="_blank" rel="noopener noreferrer">{categorySource.name} ↗</a></p>
    </details>
  )
}
