import Storefront from './Storefront'
import { brandName } from '../lib/brand'
import { mailEnabled, openStore } from '../server/orders'
import { current } from '../server/catalog'
import { advisorEnabled } from '../server/advisorSettings'
import { publicCatalog } from '../lib/catalog'
export const dynamic = 'force-dynamic'
export default function Page() {
  const db = openStore()
  try {
    const book = publicCatalog(current(db))
    if (!book.lots.length) return <div className="emptyStore">{brandName} · 暂无在售茶品，请稍后再来。</div>
    const advisorOnline = advisorEnabled(db)
    return <Storefront live={mailEnabled()} catalog={book} advisorOnline={advisorOnline} />
  } finally {
    db.close()
  }
}
