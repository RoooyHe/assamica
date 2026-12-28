import { clearSessionCookie, revokeSession } from '../../../../server/auth.ts'
export function POST(req: Request) { revokeSession(req); return Response.json({ ok: true }, { headers: { 'Set-Cookie': clearSessionCookie() } }) }
