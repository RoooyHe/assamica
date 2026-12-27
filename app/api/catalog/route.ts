import { current } from '../../../server/catalog'
import { openStore } from '../../../server/orders'
import { published } from '../../../lib/catalog'

export function GET() {
  const db = openStore()
  try {
    return Response.json(published(current(db)), { headers: { 'Cache-Control': 'no-store' } })
  } finally {
    db.close()
  }
}
