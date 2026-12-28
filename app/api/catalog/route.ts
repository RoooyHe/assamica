import { current } from '../../../server/catalog'
import { openStore } from '../../../server/orders'
import { publicCatalog } from '../../../lib/catalog'
import { advisorEnabled } from '../../../server/advisorSettings'

export function GET() {
  const db = openStore()
  try {
    return Response.json(publicCatalog(current(db)), {
      headers: { 'Cache-Control': 'no-store', 'X-Advisor-Enabled': advisorEnabled(db) ? '1' : '0' },
    })
  } finally {
    db.close()
  }
}
