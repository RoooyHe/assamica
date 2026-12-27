import { current } from '../../../server/catalog'
import { openStore } from '../../../server/orders'
import { published } from '../../../lib/catalog'
import { advisorEnabled } from '../../../server/advisorSettings'

export function GET() {
  const db = openStore()
  try {
    return Response.json(published(current(db)), {
      headers: { 'Cache-Control': 'no-store', 'X-Advisor-Enabled': advisorEnabled(db) ? '1' : '0' },
    })
  } finally {
    db.close()
  }
}
