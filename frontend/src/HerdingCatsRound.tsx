import { useEffect, useEffectEvent, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { measureWindow } from './useWindowDrag'
import { catSize, catSpeed, catSpawnInterval, keepCatOnDesktop, maxCats, needsTargetRefresh, nextSpawnAfterReturn, spawnCat, stepCats, type Cat, type CatTarget } from './herdingCatsMotion'
import { catTargets } from './herdingCatsTargets'
import type { WindowMovement } from './DesktopWindow'
import type { SystemRoute } from './herdingCatsNavigation'
import { useSoundControls } from './siteSounds'

type Grab = { id: number; pointer: number; offsetX: number; offsetY: number }
const coatLabels = { 'brown-tabby': 'Brown tabby', calico: 'Calico', tuxedo: 'Tuxedo' } as const

export default function HerdingCatsRound({ desktop, portal, portalMovement, explorerMovements, systemRoute, onReturn, onShred, onCloseWindow }: {
  desktop: RefObject<HTMLElement | null>
  portal: RefObject<HTMLDivElement | null>
  portalMovement: RefObject<WindowMovement | null>
  explorerMovements: RefObject<Map<number, WindowMovement>>
  systemRoute?: SystemRoute
  onReturn: () => void
  onShred: (ids: string[]) => void
  onCloseWindow: (instance: number) => void
}) {
  const layer = useRef<HTMLDivElement>(null)
  const cats = useRef<Cat[]>([])
  const spawnClock = useRef({ startedAt: 0, nextSpawn: catSpawnInterval })
  const grab = useRef<Grab | null>(null)
  const [visibleCats, setVisibleCats] = useState<Cat[]>([])
  const [heldCat, setHeldCat] = useState<number | null>(null)
  const { playSound } = useSoundControls()
  const finishShredding = useEffectEvent(onShred)
  const closeWindow = useEffectEvent(onCloseWindow)
  const getSystemRoute = useEffectEvent(() => systemRoute)
  const navigate = useEffectEvent((control: HTMLButtonElement) => {
    if (!control.isConnected || control.disabled) return
    control.click()
    if (control.dataset.catNav === 'start' || control.dataset.catNav?.startsWith('reveal-')) playSound('explore')
  })

  function publishCats(next: Cat[]) {
    cats.current = next
    setVisibleCats(next)
  }

  // Clear any highlight left from before the round; selection is disabled while it runs.
  useEffect(() => { window.getSelection()?.removeAllRanges() }, [])

  useEffect(() => {
    const clock = { startedAt: performance.now(), nextSpawn: catSpawnInterval }
    spawnClock.current = clock
    let previous = clock.startedAt
    let nextId = 0
    let frame: number
    const pendingRemoval = new Set<string>()
    let targets: CatTarget[] = []
    let scannedAt = -Infinity

    function animate(now: number) {
      const area = desktop.current
      const elapsed = now - clock.startedAt
      const distance = catSpeed(elapsed) * Math.min(now - previous, 50) / 1000
      previous = now

      if (area && (cats.current.length || elapsed >= clock.nextSpawn)) {
        const bounds = { width: area.clientWidth, height: area.clientHeight }
        const current = cats.current
        let updated = current
        if (current.length) {
          const movement = portalMovement.current
          if (needsTargetRefresh(current, elapsed, now - scannedAt)) {
            targets = catTargets(area, portal.current, layer.current, movement?.canMove() ? movement.minimumSize : undefined,
              explorerMovements.current, getSystemRoute())
            scannedAt = now
          }
          for (const id of pendingRemoval) {
            if (!targets.some((target) => target.id === id)) pendingRemoval.delete(id)
          }
          const step = stepCats(current, {
            targets: targets.filter(({ id }) => !pendingRemoval.has(id)),
            heldCat: grab.current?.id, elapsed, distance, area: bounds,
          })
          updated = step.cats
          // Shreds and window actions change the desktop, so rescan on the next frame.
          if (step.shredded.length || step.windowActions.length) scannedAt = -Infinity
          if (step.shredded.length) {
            for (const id of step.shredded) pendingRemoval.add(id)
            finishShredding(step.shredded)
          }
          for (const { id, action } of step.windowActions) {
            if (action.type === 'push') movement?.moveBy(action.dx, action.dy)
            else if (action.type === 'resize') movement?.resizeBy(action.edge, action.dx, action.dy)
            else if (action.type === 'expand') explorerMovements.current.get(action.instance)?.resizeBy(action.edge, action.dx, action.dy)
            else {
              pendingRemoval.add(id)
              if (action.type === 'navigate') navigate(action.control)
              else closeWindow(action.instance)
            }
          }
        }
        const opening = portal.current
        if (elapsed >= clock.nextSpawn && updated.length < maxCats && opening?.getClientRects().length) {
          const portalBounds = measureWindow(opening, area)
          if (portalBounds && portalBounds.width > 0 && portalBounds.height > 0) {
            const cat = spawnCat(nextId++, portalBounds, bounds, Math.random() * Math.PI * 2)
            updated = [...updated, { ...cat, huntAfter: elapsed + 350 }]
            clock.nextSpawn = elapsed + catSpawnInterval
          }
        }
        if (updated !== current) publishCats(updated)
      }

      frame = requestAnimationFrame(animate)
    }

    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [desktop, portal, portalMovement, explorerMovements])

  function takeCat(event: PointerEvent<HTMLButtonElement>, id: number) {
    if (event.button !== 0 || grab.current) return
    const area = desktop.current?.getBoundingClientRect()
    const cat = cats.current.find((item) => item.id === id)
    if (!area || !cat) return
    // Stop the browser from starting a text selection that sweeps across the desktop while the cat is dragged.
    event.preventDefault()

    grab.current = {
      id, pointer: event.pointerId,
      offsetX: event.clientX - area.left - cat.x,
      offsetY: event.clientY - area.top - cat.y,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (cat.work) publishCats(cats.current.map((item) => item.id === id ? { ...item, work: undefined } : item))
    setHeldCat(id)
  }

  function carryCat(event: PointerEvent<HTMLButtonElement>) {
    const held = grab.current
    const area = desktop.current
    if (!held || event.pointerId !== held.pointer || !area) return
    const bounds = area.getBoundingClientRect()
    const position = keepCatOnDesktop({
      x: event.clientX - bounds.left - held.offsetX,
      y: event.clientY - bounds.top - held.offsetY,
    }, bounds)
    publishCats(cats.current.map((cat) => cat.id === held.id ? { ...cat, ...position } : cat))
  }

  function returnCat(id: number) {
    const current = cats.current
    if (!current.some((cat) => cat.id === id)) return
    const clock = spawnClock.current
    clock.nextSpawn = nextSpawnAfterReturn(performance.now() - clock.startedAt, clock.nextSpawn, current.length)
    publishCats(current.filter((cat) => cat.id !== id))
    onReturn()
  }

  function releaseCat(event: PointerEvent<HTMLButtonElement>) {
    const held = grab.current
    if (!held || held.pointer !== event.pointerId) return
    grab.current = null
    setHeldCat(null)

    if (event.type !== 'pointerup') return
    const surface = document.elementsFromPoint(event.clientX, event.clientY)
      .find((element) => !layer.current?.contains(element))
    if (surface && portal.current?.contains(surface)) returnCat(held.id)
  }

  return (
    <div className="herding-cats-layer" ref={layer}>
      {visibleCats.map((cat) => (
        <button key={cat.id} type="button" className="herding-cat" data-coat={cat.coat} data-held={heldCat === cat.id || undefined}
          data-shredding={cat.work?.finishAt !== undefined ? cat.work.target : undefined}
          data-window-action={cat.work?.actionAt !== undefined ? cat.work.target : undefined}
          aria-label={`Return ${coatLabels[cat.coat].toLowerCase()} cat to portal`}
          style={{ width: catSize, height: catSize, transform: `translate3d(${cat.x - catSize / 2}px, ${cat.y - catSize / 2}px, 0)` }}
          onPointerDown={(event) => takeCat(event, cat.id)} onPointerMove={carryCat}
          onPointerUp={releaseCat} onPointerCancel={releaseCat} onLostPointerCapture={releaseCat}
          onClick={(event) => {
            if (event.detail !== 0 || grab.current || !portal.current?.getClientRects().length) return
            // Keyboard return: the focused cat disappears, so hand focus to the next cat instead of the page.
            returnCat(cat.id)
            requestAnimationFrame(() => layer.current?.querySelector<HTMLButtonElement>('.herding-cat')?.focus({ preventScroll: true }))
          }}>
          <span className="herding-cat-direction" data-left={cat.vx < 0 || undefined}>
            <img src={`/herding-cats/${cat.coat}-${heldCat === cat.id ? 'held' : 'run'}.png`} alt="" draggable={false} />
          </span>
          {cat.work?.finishAt !== undefined && <span className="herding-shred-cloud" aria-hidden="true">
            <span className="herding-shred-dust" />
            <span className="herding-shred-paper" />
            <span className="herding-shred-paper" />
            <span className="herding-shred-paper" />
          </span>}
        </button>
      ))}
    </div>
  )
}
