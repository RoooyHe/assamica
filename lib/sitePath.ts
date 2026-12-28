export function sitePath(path: string) {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || ''
  const normalized = path.startsWith('/') ? path : '/' + path
  if (!base || normalized === base || normalized.startsWith(base + '/')) return normalized
  return base + normalized
}
