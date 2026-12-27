import { parentPort, workerData } from 'node:worker_threads'
import { openStore } from '../../server/orders.ts'
import { record } from '../../server/followup.ts'
import { batch } from '../../server/production.ts'
import { dispatch } from '../../server/shipping.ts'

const db = openStore(workerData.dir)
parentPort!.once('message', () => {
  try {
    const result = workerData.dispatch
      ? dispatch(db, workerData.dispatch)
      : workerData.issue
        ? batch(db, { id: workerData.id, revision: 1, action: '领料', quantity: 8 })
        : record(db, { id: workerData.id, state: '已确认', revision: 0, memo: '' })
    parentPort!.postMessage(result.code)
  } finally {
    db.close()
  }
})
parentPort!.postMessage('ready')
