import Configurator from './Configurator'
import { brandName } from '../lib/brand'
import { mailEnabled, openStore } from '../server/orders'
import { current } from '../server/catalog'
import { published } from '../lib/catalog'
export const dynamic = 'force-dynamic'
export default function Page() {
  const db = openStore()
  try {
    const book = published(current(db))
    if (!book.lots.length) return <div className="emptyStore">{brandName} · 暂无在售茶品，请稍后再来。</div>
    return <Configurator live={mailEnabled()} catalog={book} />
  } finally {
    db.close()
  }
}
