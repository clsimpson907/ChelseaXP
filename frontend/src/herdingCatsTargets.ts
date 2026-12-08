import { catTargetPriority, explorerExpansionOffsets, portalPushOffset, portalResizeOffset, type CatTarget } from './herdingCatsMotion'
import { systemNavigationControl, type SystemRoute } from './herdingCatsNavigation'
import { measureWindow } from './useWindowDrag'
import type { WindowMovement } from './DesktopWindow'

const windowSelector = '.app-window[data-window-instance]'
type TargetPriority = Pick<CatTarget, 'forFolder' | 'forNavigation' | 'forSystem32'>

export function catTargets(area: HTMLElement, portal: HTMLElement | null, catLayer: HTMLElement | null,
  portalMinimumSize: WindowMovement['minimumSize'] | undefined, explorerMovements: ReadonlyMap<number, WindowMovement>,
  systemRoute?: SystemRoute): CatTarget[] {
  const bounds = area.getBoundingClientRect()
  const portalWindow = portal?.closest(windowSelector)
  const windowsWithFiles = new Set<Element>()
  const windowsWithItems = new Set<Element>()
  const clippedItems: { id: string; control: HTMLElement; icon: Element; priority: TargetPriority }[] = []

  function surfacesAt(x: number, y: number) {
    // The menu's click-away layer is transparent. Only the menu itself can cover a target.
    return document.elementsFromPoint(x, y)
      .filter((element) => !catLayer?.contains(element) && !element.matches('.menu-dismiss'))
  }

  function inspect(control: HTMLElement, icon: Element = control, inTaskbar = false) {
    const rect = icon.getBoundingClientRect()
    if (!rect.width || !rect.height) return {}

    const ownWindow = control.closest(windowSelector)
    let blocker: Element | undefined
    // Try the center first, then points near the corners for partially covered icons.
    for (const [horizontal, vertical] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) {
      const x = rect.left + rect.width * horizontal
      const y = rect.top + rect.height * vertical
      if (x < bounds.left || x >= bounds.right || y < bounds.top || (!inTaskbar && y >= bounds.bottom)) continue

      const stack = surfacesAt(x, y)
      const top = stack[0]
      if (!top) continue
      if (control.contains(top)) return { point: { x: x - bounds.left, y: y - bounds.top } }
      // An icon under another window still appears in the hit stack. A clipped icon doesn't.
      const frontWindow = top.closest(windowSelector)
      if (frontWindow && frontWindow !== ownWindow && stack.some((element) => control.contains(element))) {
        blocker ??= frontWindow
      }
    }
    return { blocker }
  }

  function collectTargets(selector: string, priority: TargetPriority = {}) {
    const targets: CatTarget[] = []
    const visible = new Set<string>()
    const windowsWithTargets = priority.forSystem32 ? new Set(windowsWithItems)
      : priority.forFolder ? new Set(windowsWithFiles) : windowsWithFiles
    const blocked: { id: string; window: Element; icon: Element }[] = []

    for (const control of area.querySelectorAll<HTMLElement>(selector)) {
      const id = control.dataset.desktopFile ?? control.dataset.explorerFile ?? control.dataset.catFolder ?? control.dataset.catSystem32
      const icon = control.querySelector('.explorer-folder-thumbnail, img')
      if (!id || !icon) continue
      const { point, blocker } = inspect(control, icon)
      if (point) {
        targets.push({ id, ...point, surface: control, ...priority })
        visible.add(id)
        const window = control.closest(windowSelector)
        if (window) {
          windowsWithTargets.add(window)
          windowsWithItems.add(window)
        }
      } else if (blocker) blocked.push({ id, window: blocker, icon })
      else if (control.closest('.explorer-files')) clippedItems.push({ id, control, icon, priority })
    }

    addBlockerTargets(targets, blocked.filter(({ id }) => !visible.has(id)), windowsWithTargets, priority)
    return targets
  }

  function expansionTargets(items: CatTarget[]) {
    const exposed = new Set(items.filter(({ windowAction }) => !windowAction).map(({ id }) => id))
    // Offer one resize per window. Pick the best target type and then the shortest pull.
    const choices = new Map<number, { amount: number; target: CatTarget }>()
    const desktop = { width: area.clientWidth, height: area.clientHeight }

    for (const { id, control, icon, priority } of clippedItems) {
      if (exposed.has(id)) continue
      const window = control.closest<HTMLElement>(windowSelector)
      const scrollbox = control.closest<HTMLElement>('.explorer-items[data-view="Filmstrip"]') ?? control.closest<HTMLElement>('.explorer-files')
      if (!window || !scrollbox || !icon.getClientRects().length) continue
      const instance = Number(window.dataset.windowInstance)
      if (!explorerMovements.get(instance)?.canMove()) continue

      const windowBounds = measureWindow(window, area)!
      const scrollBounds = measureWindow(scrollbox, area)!
      const iconBounds = measureWindow(icon, area)!
      const viewport = {
        x: scrollBounds.x + scrollbox.clientLeft, y: scrollBounds.y + scrollbox.clientTop,
        width: scrollbox.clientWidth, height: scrollbox.clientHeight,
      }
      const center = { x: iconBounds.x + iconBounds.width / 2, y: iconBounds.y + iconBounds.height / 2 }
      for (const offset of explorerExpansionOffsets(windowBounds, viewport, center, desktop)) {
        const amount = Math.abs(offset.dx) + Math.abs(offset.dy)
        const previous = choices.get(instance)
        const windowAction = { type: 'expand', instance, ...offset } as const
        const rank = catTargetPriority({ ...priority, windowAction })
        if (previous) {
          const previousRank = catTargetPriority(previous.target)
          if (rank > previousRank || (rank === previousRank && amount >= previous.amount)) continue
        }
        const x = bounds.left + center.x + Math.min(0, offset.dx)
        const y = bounds.top + center.y + Math.min(0, offset.dy)
        const [front] = surfacesAt(x, y)
        if (!front || !area.contains(front)) continue
        const frontWindow = front.closest<HTMLElement>(windowSelector)
        if (frontWindow && Number(frontWindow.style.zIndex) > Number(window.style.zIndex)) continue

        const edge = window.querySelector<HTMLElement>(`:scope > .window-resize-edge[data-edge="${offset.edge}"]`)
        if (!edge) continue
        const { point } = inspect(edge)
        if (!point) continue
        choices.set(instance, { amount, target: { id: `expand-window-${instance}`, ...point, surface: edge, ...priority, windowAction } })
      }
    }
    return [...choices.values()].map(({ target }) => target)
  }

  function addBlockerTargets(targets: CatTarget[], blocked: { window: Element; icon: Element }[],
    windowsWithTargets: Set<Element>, priority: TargetPriority) {
    const checkedWindows = new Set<Element>()
    let portalActionAdded = false
    function addWindowTarget(window: Element, covered: Element) {
      if (!area.contains(window)) return
      if (window === portalWindow) {
        if (portalActionAdded || !portalMinimumSize) return
        const portalBounds = measureWindow(window, area)
        const coveredBounds = measureWindow(covered, area)
        if (!portalBounds || !coveredBounds) return
        const resize = portalResizeOffset(portalBounds, coveredBounds, portalMinimumSize)
        let selector: string
        let action: NonNullable<CatTarget['windowAction']>
        if (resize) {
          selector = `:scope > .window-resize-edge[data-edge="${resize.edge}"]`
          action = { type: 'resize', ...resize }
        } else {
          const offset = portalPushOffset(portalBounds, coveredBounds, { width: area.clientWidth, height: area.clientHeight })
          if (!offset) return
          selector = ':scope > .title-bar > span'
          action = { type: 'push', ...offset }
        }
        const control = window.querySelector<HTMLElement>(selector)
        if (!control) return
        const { point, blocker } = inspect(control)
        if (point) {
          targets.push({ id: `${action.type}-portal`, ...point, surface: control, ...priority, windowAction: action })
          portalActionAdded = true
        } else if (blocker) addWindowTarget(blocker, control)
        return
      }

      if (checkedWindows.has(window)) return
      checkedWindows.add(window)
      if (windowsWithTargets.has(window)) return
      const button = window.querySelector<HTMLElement>(':scope > .title-bar .window-close')
      if (!button) return
      const { point, blocker } = inspect(button)
      if (point) {
        const instance = Number((window as HTMLElement).dataset.windowInstance)
        targets.push({ id: `window-${instance}`, ...point, surface: button, ...priority, windowAction: { type: 'close', instance } })
      } else if (blocker) addWindowTarget(blocker, button)
    }

    for (const { window, icon } of blocked) addWindowTarget(window, icon)
  }

  const items = [
    ...collectTargets('.shortcuts > [data-desktop-file], [data-explorer-file]'),
    ...collectTargets('[data-cat-folder]', { forFolder: true }),
    ...collectTargets('[data-cat-system32]', { forSystem32: true }),
  ]
  const targets = [...items, ...expansionTargets(items)]
  const control = systemRoute ? systemNavigationControl(area, systemRoute) : undefined
  if (control && !control.disabled) {
    const { point, blocker } = inspect(control, control, Boolean(control.closest('.taskbar')))
    if (point) {
      targets.push({ id: `navigate-${control.dataset.catNav ?? control.id}`, ...point, surface: control, forNavigation: true,
        windowAction: { type: 'navigate', control } })
    } else if (blocker) addBlockerTargets(targets, [{ window: blocker, icon: control }], windowsWithItems, { forNavigation: true })
  }
  return targets
}
