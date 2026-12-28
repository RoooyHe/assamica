import type { Lot } from '../lib/catalog'
import { product, categorySource } from '../lib/product'
import { modes } from '../lib/inquiry'
import styles from './Inquiry.module.css'

type Mode = typeof modes[number]

export default function ProductInfo({ lot, showPaths = true, onMode }: {
  lot: Lot
  showPaths?: boolean
  onMode?: (mode: Mode) => void
}) {
  const item = product(lot)
  return (
    <details className={styles.product} open={showPaths}>
      <summary>{item.name} · {item.status}　查看出处</summary>
      <p>{lot.id} · {item.description}</p>
      <p><b>资料可信状态</b>　{item.verificationLabel}</p>
      <p><b>现有规格</b>　{item.specs}</p>
      <p><b>可咨询</b>　分装、品牌包装、茶款研发与打样</p>
      <p><b>可承接范围</b>　{item.capabilities.length ? item.capabilities.join('、') : '待厂家核实'}</p>
      <p><b>待确认</b>　实际供量、起订量、交期与成交价</p>
      {showPaths && (
        <div className={styles.paths} aria-label="企业合作路径">
          <p className={styles.pathsTitle}><b>企业合作路径</b>　先选择需求方向，再补齐询价资料</p>
          <div className={styles.pathGrid}>
            <div className={styles.pathCard}>
              <strong>现款换包装</strong>
              <span>沿用现有茶款，改外盒、内包装或内外包装。</span>
              <small>需要确认包装范围、标识文件、打样、起订量和排期。</small>
              {onMode && <button type="button" onClick={() => onMode('现款换包装')}>选择此路径</button>}
            </div>
            <div className={styles.pathCard}>
              <strong>开发新茶款</strong>
              <span>由品牌提出口味要求，供应方参与研发与生产。</span>
              <small>需要茶样确认，配方、报价和原排期不能直接沿用。</small>
              {onMode && <button type="button" onClick={() => onMode('开发新茶款')}>选择此路径</button>}
            </div>
          </div>
        </div>
      )}
      <p><b>批次资料</b>　{item.url
        ? <a href={item.url} target="_blank" rel="noopener noreferrer">{item.source} ↗</a>
        : item.source}</p>
      <p>品类参考 · <a href={categorySource.url} target="_blank" rel="noopener noreferrer">{categorySource.name} ↗</a></p>
    </details>
  )
}
