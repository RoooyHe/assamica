export async function readForm(req: Request, limit: number) {
  const type = req.headers.get('content-type') || ''
  if (!type.startsWith('multipart/form-data;') || Number(req.headers.get('content-length')) > limit)
    return null
  const reader = req.body?.getReader()
  if (!reader) return null
  let size = 0
  const parts: Uint8Array[] = []
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      return null
    }
    parts.push(value)
  }
  return new Response(Buffer.concat(parts), { headers: { 'Content-Type': type } })
    .formData()
    .catch(() => null)
}
