import type { ResizeEdge } from './DesktopWindow'

export const catSize = 64
export const maxCats = 10
export const catSpawnInterval = 1000

const shredRampTime = 90_000
const speedRampTime = 150_000
const windowActionDelay = 350
const coats = ['brown-tabby', 'calico', 'tuxedo'] as const

type Point = { x: number; y: number }
type Size = { width: number; height: number }
type Portal = Point & Size
type PortalPush = { dx: number; dy: number }
type ResizeOffset = PortalPush & { edge: ResizeEdge }
type WindowAction = { type: 'close'; instance: number } | { type: 'navigate'; control: HTMLButtonElement }
  | ({ type: 'push' } & PortalPush) | ({ type: 'resize' } & ResizeOffset) | ({ type: 'expand'; instance: number } & ResizeOffset)
export type CatTarget = Point & { id: string; surface?: Element; forFolder?: boolean; forNavigation?: boolean; forSystem32?: boolean; windowAction?: WindowAction }

export type Cat = Point & {
  id: number
  coat: typeof coats[number]
  vx: number
  vy: number
  huntAfter?: number
  work?: { target: string; surface?: Element; finishAt?: number; actionAt?: number }
}

// Scanning the DOM for targets is expensive, so a round reuses the last scan for up to this long.
export const targetRefreshInterval = 100

/**
 * Whether a round must rescan targets on this frame. It rescans once the last scan is old, and on
 * every frame while any cat is about to finish a shred or window action, so a file covered or moved
 * at the last moment is still saved.
 */
export function needsTargetRefresh(cats: Cat[], elapsed: number, sinceLastScan: number) {
  if (sinceLastScan >= targetRefreshInterval) return true
  const deadline = elapsed + targetRefreshInterval
  return cats.some(({ work }) => work !== undefined &&
    ((work.finishAt ?? Infinity) <= deadline || (work.actionAt ?? Infinity) <= deadline))
}

export function catSpeed(elapsed: number) {
  const progress = Math.max(0, Math.min(elapsed / speedRampTime, 1))
  const eased = progress * progress * (3 - 2 * progress)
  return 110 + 90 * eased
}

export function nextSpawnAfterReturn(elapsed: number, scheduled: number, catCount: number) {
  // Freeing a slot at the cap starts a full wait. Returning a second cat keeps that deadline.
  return catCount === maxCats ? elapsed + catSpawnInterval : scheduled
}

export function catShredDuration(elapsed: number) {
  return 3000 - 2000 * Math.min(elapsed / shredRampTime, 1)
}

export function portalResizeOffset(portal: Portal, blocked: Point & Size, minimum: Size): ResizeOffset | undefined {
  const horizontalRoom = portal.width - minimum.width
  const verticalRoom = portal.height - minimum.height
  const edges = [
    { edge: 'w', needed: blocked.x + blocked.width - portal.x + 1, room: horizontalRoom },
    { edge: 'e', needed: portal.x + portal.width - blocked.x + 1, room: horizontalRoom },
    { edge: 'n', needed: blocked.y + blocked.height - portal.y + 1, room: verticalRoom },
    { edge: 's', needed: portal.y + portal.height - blocked.y + 1, room: verticalRoom },
  ] as const
  const candidates = edges.filter(({ needed, room }) => needed > 0 && room > 0).sort((a, b) => {
    const aGap = Math.max(0, a.needed - a.room)
    const bGap = Math.max(0, b.needed - b.room)
    return aGap - bGap || a.needed - b.needed
  })
  const choice = candidates[0]
  if (!choice) return
  const amount = Math.min(choice.needed, choice.room)
  return {
    edge: choice.edge,
    dx: choice.edge === 'w' ? amount : choice.edge === 'e' ? -amount : 0,
    dy: choice.edge === 'n' ? amount : choice.edge === 's' ? -amount : 0,
  }
}

export function explorerExpansionOffsets(window: Portal, viewport: Portal, icon: Point, desktop: Size): ResizeOffset[] {
  const right = viewport.x + viewport.width
  const bottom = viewport.y + viewport.height
  const offsets: ResizeOffset[] = []

  // Growing the viewport can reveal more content to the right or below its current scroll position.
  if (icon.y >= bottom && icon.x >= viewport.x && icon.x < right) {
    const amount = Math.ceil(icon.y - bottom + 1)
    if (amount <= desktop.height - window.y - window.height) offsets.push({ edge: 's', dx: 0, dy: amount })
    if (amount <= window.y) offsets.push({ edge: 'n', dx: 0, dy: -amount })
  }
  if (icon.x >= right && icon.y >= viewport.y && icon.y < bottom) {
    const amount = Math.ceil(icon.x - right + 1)
    if (amount <= desktop.width - window.x - window.width) offsets.push({ edge: 'e', dx: amount, dy: 0 })
    if (amount <= window.x) offsets.push({ edge: 'w', dx: -amount, dy: 0 })
  }
  return offsets
}

export function portalPushOffset(portal: Portal, blocked: Point & Size, area: Size): PortalPush | undefined {
  const offsets = [
    { dx: blocked.x - portal.x - portal.width - 1, dy: 0 },
    { dx: blocked.x + blocked.width - portal.x + 1, dy: 0 },
    { dx: 0, dy: blocked.y - portal.y - portal.height - 1 },
    { dx: 0, dy: blocked.y + blocked.height - portal.y + 1 },
  ]
  let nearest: PortalPush | undefined
  let distance = Infinity
  for (const { dx, dy } of offsets) {
    const x = portal.x + dx
    const y = portal.y + dy
    if (x < 0 || y < 0 || x + portal.width > area.width || y + portal.height > area.height) continue
    const length = Math.abs(dx) + Math.abs(dy)
    if (length < distance) {
      distance = length
      nearest = { dx, dy }
    }
  }
  return nearest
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

type CatStep = {
  targets: CatTarget[]
  heldCat: number | undefined
  elapsed: number
  distance: number
  area: Size
}

export function stepCats(cats: Cat[], { targets, heldCat, elapsed, distance, area }: CatStep) {
  // Match the actual icon as well as the item ID so a second view can't inherit a shred timer.
  const currentTargets = cats.map(({ id: catId, work }) => {
    if (!work || catId === heldCat) return
    return targets.find(({ id, surface }) => id === work.target && surface === work.surface)
  })
  const claimed = new Set(currentTargets.flatMap((target) => target ? [target.id] : []))
  const shredded: string[] = []
  const windowActions: { id: string; action: WindowAction }[] = []
  const updated = cats.map((cat, index) => {
    if (cat.id === heldCat) return cat
    if (elapsed < (cat.huntAfter ?? 0)) return moveCat(cat, distance, area)

    const current = currentTargets[index]
    const target = current ?? closestUnclaimedTarget(cat, targets, claimed)
    if (!target) return moveCat({ ...cat, work: undefined }, distance, area)

    claimed.add(target.id)
    const position = keepCatOnDesktop(target, area)
    const finishAt = current ? cat.work?.finishAt : undefined
    if (finishAt !== undefined) {
      if (elapsed < finishAt) return { ...cat, ...position }
      shredded.push(target.id)
      return { ...cat, ...position, work: undefined }
    }

    const dx = position.x - cat.x
    const dy = position.y - cat.y
    const remaining = Math.hypot(dx, dy)
    if (remaining <= distance) {
      if (target.windowAction) {
        // Every window action waits, so the target scan is refreshed before the cat commits.
        const actionAt = (current && cat.work?.actionAt) ?? elapsed + windowActionDelay
        if (elapsed < actionAt) return { ...cat, ...position, work: { target: target.id, surface: target.surface, actionAt } }
        windowActions.push({ id: target.id, action: target.windowAction })
        return { ...cat, ...position, work: undefined }
      }
      return { ...cat, ...position, work: { target: target.id, surface: target.surface, finishAt: elapsed + catShredDuration(elapsed) } }
    }

    const vx = dx / remaining
    const vy = dy / remaining
    return { ...cat, x: cat.x + vx * distance, y: cat.y + vy * distance, vx, vy, work: { target: target.id, surface: target.surface } }
  })

  return { cats: updated, shredded, windowActions }
}

function closestUnclaimedTarget(cat: Cat, targets: CatTarget[], claimed: Set<string>) {
  let closest: CatTarget | undefined
  let bestPriority = Infinity
  let bestDistance = Infinity
  for (const target of targets) {
    if (claimed.has(target.id)) continue
    const priority = catTargetPriority(target)
    const distance = (target.x - cat.x) ** 2 + (target.y - cat.y) ** 2
    if (priority < bestPriority || (priority === bestPriority && distance < bestDistance)) {
      bestPriority = priority
      bestDistance = distance
      closest = target
    }
  }
  return closest
}

export function catTargetPriority(target: Pick<CatTarget, 'forFolder' | 'forNavigation' | 'forSystem32' | 'windowAction'>) {
  if (target.forSystem32) return 5
  if (target.forNavigation) return 4
  return (target.forFolder ? 2 : 0) + (target.windowAction ? 1 : 0)
}
