export const catSize = 64
export const maxCats = 6
export const firstSpawnDelay = 2000

const difficultyTime = 90_000
const coats = ['brown-tabby', 'calico', 'tuxedo'] as const

type Point = { x: number; y: number }
type Size = { width: number; height: number }
type Portal = Point & Size

export type Cat = Point & {
  id: number
  coat: typeof coats[number]
  vx: number
  vy: number
}

export function catSpeed(elapsed: number) {
  return 110 + 90 * Math.min(elapsed / difficultyTime, 1)
}

export function catSpawnInterval(elapsed: number) {
  return 8000 - 4000 * Math.min(elapsed / difficultyTime, 1)
}

function edgeInset(length: number) {
  return Math.min(catSize / 2, length / 2)
}

export function keepCatOnDesktop(point: Point, area: Size): Point {
  const left = edgeInset(area.width)
  const top = edgeInset(area.height)
  return {
    x: Math.max(left, Math.min(point.x, area.width - left)),
    y: Math.max(top, Math.min(point.y, area.height - top)),
  }
}

export function spawnCat(id: number, portal: Portal, area: Size, angle: number): Cat {
  const vx = Math.cos(angle)
  const vy = Math.sin(angle)
  // Start just inside the edge the cat is about to run through.
  const edge = Math.min(portal.width / 2 / Math.abs(vx), portal.height / 2 / Math.abs(vy))
  const distance = Math.max(0, edge - catSize / 3)
  const position = keepCatOnDesktop({
    x: portal.x + portal.width / 2 + vx * distance,
    y: portal.y + portal.height / 2 + vy * distance,
  }, area)
  return { id, coat: coats[id % coats.length], ...position, vx, vy }
}

export function moveCat(cat: Cat, distance: number, area: Size): Cat {
  const next = { x: cat.x + cat.vx * distance, y: cat.y + cat.vy * distance }
  const position = keepCatOnDesktop(next, area)
  return {
    ...cat,
    ...position,
    vx: next.x === position.x ? cat.vx : Math.sign(position.x - next.x) * Math.abs(cat.vx),
    vy: next.y === position.y ? cat.vy : Math.sign(position.y - next.y) * Math.abs(cat.vy),
  }
}
