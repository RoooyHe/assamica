import type { DatabaseSync } from 'node:sqlite'
export function initBilling(db: DatabaseSync) {
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='view' AND name='orderBalances'").get()) return
  db.exec(`
 BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS paymentDefault (key INTEGER PRIMARY KEY,percent INTEGER NOT NULL CHECK(percent BETWEEN 0 AND 100));
 INSERT OR IGNORE INTO paymentDefault VALUES(1,30);
 CREATE TABLE IF NOT EXISTS paymentTerms(id TEXT PRIMARY KEY REFERENCES orders(id),percent INTEGER NOT NULL CHECK(percent BETWEEN 0 AND 100));
 INSERT OR IGNORE INTO paymentTerms SELECT DISTINCT id,30 FROM reservations;
 CREATE TABLE IF NOT EXISTS vouchers (
  id TEXT NOT NULL REFERENCES orders(id), num INTEGER NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), method TEXT NOT NULL,
  reference TEXT COLLATE NOCASE NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '', reviewed INTEGER, digest TEXT NOT NULL, image BLOB NOT NULL, PRIMARY KEY(id,num)
 );
 CREATE UNIQUE INDEX IF NOT EXISTS pendingReference ON vouchers(id,reference) WHERE status<>'已退回';
 CREATE UNIQUE INDEX IF NOT EXISTS pendingImage ON vouchers(id,digest) WHERE status<>'已退回';
 CREATE TABLE IF NOT EXISTS cashLedger(
  id TEXT NOT NULL REFERENCES orders(id),num INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('收款','退款')),
  amount INTEGER NOT NULL CHECK(amount>0), method TEXT NOT NULL, reference TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created INTEGER NOT NULL, voucher INTEGER, service INTEGER, PRIMARY KEY(id,num),UNIQUE(id,voucher),
  FOREIGN KEY(id,voucher) REFERENCES vouchers(id,num), FOREIGN KEY(id,service) REFERENCES services(id,num)
 );
 -- Legacy service amounts represented money already returned offline.
 INSERT OR IGNORE INTO cashLedger(id,num,kind,amount,method,reference,created,service)
 SELECT id,num,'退款',refund,'历史线下退款','历史-'||id||'-'||num,returned,num FROM services WHERE refund>0 AND returned IS NOT NULL;
 CREATE VIEW IF NOT EXISTS orderBalances AS
 WITH bill AS (
 SELECT o.id, coalesce(t.percent,30) AS percent,
  (f.state IN ('已确认','生产中','已完工') OR (f.state='已关闭' AND p.completed=json_extract(o.snapshot,'$.request.config.quantity'))) AND t.id IS NOT NULL AS active,
  coalesce(json_extract(c.sheet,'$.revenue'),json_extract(o.snapshot,'$.estimate.total')) AS gross,
  json_extract(c.sheet,'$.revenue') IS NULL AS estimated,
  coalesce(s.refunds,0) AS credit,
  coalesce(l.collected,0) AS collected, coalesce(l.refundsPaid,0) AS refundsPaid,
  (SELECT count(*) FROM vouchers v WHERE v.id=o.id AND status='待核实') AS verifying
 FROM orders o LEFT JOIN paymentTerms t ON o.id=t.id
 LEFT JOIN followup f ON f.id=o.id AND f.revision=(SELECT max(revision) FROM followup WHERE id=o.id)
 LEFT JOIN productionTotals p ON p.id=o.id
 LEFT JOIN costSheets c ON c.id=o.id AND c.revision=(SELECT max(revision) FROM costSheets WHERE id=o.id)
 LEFT JOIN serviceTotals s ON s.id=o.id
 LEFT JOIN (SELECT id,sum(IIF(kind='收款',amount,0)) AS collected,sum(IIF(kind='退款',amount,0)) AS refundsPaid FROM cashLedger GROUP BY id) l ON l.id=o.id
 ), net AS (SELECT *, IIF(active,gross-credit,0) AS due,collected-refundsPaid AS paid FROM bill)
 SELECT *,max(0,due-paid) AS unpaid,max(0,paid-due) AS excess,
 CASE WHEN paid>due THEN '待退款' WHEN NOT active THEN NULL WHEN paid=due THEN '已结清' WHEN paid<=0 THEN '未收款' ELSE '部分收款' END AS paymentState
 FROM net;
 COMMIT;`)
}
