import { deliver } from './deliver.ts'
import { openStore } from './orders.ts'
import { processChannelQueue, retryChannelAlerts } from './channels.ts'
await deliver()
const db = openStore()
try { await processChannelQueue(db); await retryChannelAlerts(db) } finally { db.close() }
