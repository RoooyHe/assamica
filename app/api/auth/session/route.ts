import { sessionUser } from '../../../../server/auth.ts'
export function GET(req: Request) { return Response.json({ user: sessionUser(req) }, { headers: { 'Cache-Control': 'private, no-store' } }) }
