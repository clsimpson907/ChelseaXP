import { premadeModifiedAt } from './explorerLocations'
import type { SessionFile } from './recycleFolders'

const origin = 'https://cataas.com'
const pageSize = 24
const gallerySize = 4
const imageTypes = new Map([
  ['image/jpeg', { extension: 'jpg', label: 'JPEG Image' }],
  ['image/png', { extension: 'png', label: 'PNG Image' }],
  ['image/gif', { extension: 'gif', label: 'GIF Image' }],
  ['image/webp', { extension: 'webp', label: 'WebP Image' }],
])

let sessionCats: Promise<SessionFile[]> | undefined

export function loadSessionCats() {
  // Keep the same set across Explorer windows. An unavailable service leaves the gallery empty.
  return sessionCats ??= drawCats().catch(() => [])
}

async function drawCats(): Promise<SessionFile[]> {
  const signal = AbortSignal.timeout(8000)
  async function getJson(path: string): Promise<unknown> {
    const response = await fetch(origin + path, { signal, redirect: 'error' })
    if (!response.ok) throw new Error('CATAAS metadata unavailable')
    return response.json()
  }

  const totals = await getJson('/api/count')
  const count = totals && typeof totals === 'object' && 'count' in totals ? totals.count : undefined
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) return []

  const limit = Math.min(count, pageSize)
  const skip = Math.floor(Math.random() * (count - limit + 1))
  const page = await getJson(`/api/cats?limit=${limit}&skip=${skip}`)
  if (!Array.isArray(page)) return []

  const candidates = new Map<string, { extension: string; label: string }>()
  for (const record of page.slice(0, limit)) {
    if (!record || typeof record !== 'object') continue
    const { id, mimetype } = record
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || typeof mimetype !== 'string') continue
    const imageType = imageTypes.get(mimetype)
    if (imageType && !candidates.has(id)) candidates.set(id, imageType)
  }

  const pool = [...candidates]
  const cats: SessionFile[] = []
  while (cats.length < gallerySize && pool.length) {
    const [[id, { extension, label }]] = pool.splice(Math.floor(Math.random() * pool.length), 1)
    cats.push({
      id: `picture-cats-${id}`,
      name: `Cat-${String(cats.length + 1).padStart(2, '0')}.${extension}`,
      parent: 'cats',
      icon: 'take-picture',
      type: label,
      modifiedAt: premadeModifiedAt,
      imageSrc: `${origin}/cat/${encodeURIComponent(id)}`,
    })
  }
  return cats
}
