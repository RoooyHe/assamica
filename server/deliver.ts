import nodemailer from 'nodemailer'
import { mailEnabled, openStore } from './orders.ts'
import { message } from './proofs.ts'

export async function deliver(onlyId?: string) {
  if (!mailEnabled()) return
  const db = openStore()
  try {
    const port = Number(process.env.SMTP_PORT || 465)
    const smtp = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: true,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    })

    for (const table of ['mail', 'reviews'] as const) {
      db.prepare(`UPDATE ${table} SET status='check' WHERE status='sending' AND updated<?`).run(
        Date.now() - 900000,
      )
      const claim = db.prepare(`UPDATE ${table} SET status='sending',attempts=attempts+1,updated=?
WHERE rowid=(SELECT rowid FROM ${table} WHERE status='pending' AND recipient=? AND updated<=? AND (? IS NULL OR id=?) ORDER BY updated,rowid LIMIT 1)
RETURNING rowid AS task,id,recipient,attempts${table === 'reviews' ? ',decision' : ''}`)
      while (true) {
        const row = claim.get(
          Date.now(),
          process.env.FACTORY_EMAIL!,
          Date.now(),
          onlyId ?? null,
          onlyId ?? null,
        )
        if (!row) break
        let status = 'accepted',
          delay = 0
        try {
          await smtp.sendMail({
            from: process.env.MAIL_FROM,
            to: String(row.recipient),
            ...(table === 'mail'
              ? message(db, String(row.id))
              : {
                  subject: '【打样审批】' + row.id + ' · ' + row.decision,
                  text:
                    '采购单 ' +
                    row.id +
                    ' 的打样状态已更新为「' +
                    row.decision +
                    '」。请登录厂家后台查看审批记录。',
                }),
          })
        } catch (e) {
          const code = (e as { responseCode?: number }).responseCode
          if (code && code >= 400 && code < 500 && Number(row.attempts) <= 3) {
            status = 'pending'
            delay = [1, 5, 30][Number(row.attempts) - 1] * 60000
          } else status = code ? 'failed' : 'check'
        }

        db.prepare(`UPDATE ${table} SET status=?,updated=? WHERE rowid=? AND status='sending'`).run(
          status,
          Date.now() + delay,
          row.task!,
        )
      }
    }
  } finally {
    db.close()
  }
}
