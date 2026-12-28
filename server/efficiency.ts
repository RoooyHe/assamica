import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'

export function initEfficiency(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS efficiencyTrials(
    id TEXT PRIMARY KEY, task TEXT NOT NULL, method TEXT NOT NULL,
    durationSec INTEGER NOT NULL, rounds INTEGER NOT NULL, missingFields INTEGER NOT NULL,
    errors INTEGER NOT NULL, changeAccuracy INTEGER NOT NULL, satisfaction INTEGER NOT NULL,
    reuseIntent INTEGER NOT NULL, notes TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL
  )`)
}

function integer(value: unknown, min: number, max: number) {
  const n = Math.floor(Number(value))
  return Number.isInteger(n) && n >= min && n <= max ? n : null
}

export function listTrials(db: DatabaseSync) {
  initEfficiency(db)
  return db.prepare('SELECT * FROM efficiencyTrials ORDER BY created DESC LIMIT 500').all()
}

export function recordTrial(db: DatabaseSync, input: any) {
  initEfficiency(db)
  const task = String(input.task || '').trim().slice(0, 200), method = String(input.method || '').trim().slice(0, 40)
  const durationSec = integer(input.durationSec, 1, 86400), rounds = integer(input.rounds, 0, 1000), missingFields = integer(input.missingFields, 0, 1000), errors = integer(input.errors, 0, 1000), changeAccuracy = integer(input.changeAccuracy, 0, 100), satisfaction = integer(input.satisfaction, 0, 10), reuseIntent = integer(input.reuseIntent, 0, 10)
  if (!task || !method || [durationSec, rounds, missingFields, errors, changeAccuracy, satisfaction, reuseIntent].some((v) => v == null)) return { code: 422, error: '效率记录字段无效。' }
  const id = randomUUID(), created = Date.now()
  db.prepare('INSERT INTO efficiencyTrials(id,task,method,durationSec,rounds,missingFields,errors,changeAccuracy,satisfaction,reuseIntent,notes,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, task, method, durationSec, rounds, missingFields, errors, changeAccuracy, satisfaction, reuseIntent, String(input.notes || '').slice(0, 500), created)
  return { code: 201, id }
}
