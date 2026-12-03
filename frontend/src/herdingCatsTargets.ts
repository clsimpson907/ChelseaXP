import { portalPushOffset, portalResizeOffset, type CatTarget } from './herdingCatsMotion'
import { measureWindow } from './useWindowDrag'
import type { WindowMovement } from './DesktopWindow'

const windowSelector = '.app-window[data-window-instance]'

export function catTargets(area: HTMLElement, portal: HTMLElement | null, catLayer: HTMLElement | null,
  portalMinimumSize: WindowMovement['minimumSize'] | undefined): CatTarget[] {
  const bounds = area.getBoundingClientRect()
  const portalWindow = portal?.closest(windowSelector)
  const windowsWithFiles = new Set<Element>()

  function inspect(control: HTMLElement, icon: Element = control) {
    const rect = icon.getBoundingClientRect()
    if (!rect.width || !rect.height) return {}

    const ownWindow = control.closest(windowSelector)
    let blocker: Element | undefined
    // Try the center first, then points near the corners for partially covered icons.
    for (const [horizontal, vertical] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) {
      const x = rect.left + rect.width * horizontal
      const y = rect.top + rect.height * vertical
      if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) continue

      const stack = document.elementsFromPoint(x, y).filter((element) => !catLayer?.contains(element))
      const top = stack[0]
      if (!top) continue
      if (control.contains(top)) return { point: { x: x - bounds.left, y: y - bounds.top } }
      const frontWindow = top.closest(windowSelector)
      if (frontWindow && frontWindow !== ownWindow && stack.some((element) => control.contains(element))) {
        blocker ??= frontWindow
      }
    }
    return { blocker }
  }

  function collectTargets(selector: string, forFolder: boolean) {
    const targets: CatTarget[] = []
    const visible = new Set<string>()
    const windowsWithTargets = forFolder ? new Set(windowsWithFiles) : windowsWithFiles
    const blocked: { id: string; window: Element; icon: Element }[] = []

    for (const control of area.querySelectorAll<HTMLElement>(selector)) {
      const id = control.dataset.desktopFile ?? control.dataset.explorerFile ?? control.dataset.catFolder
      const icon = control.querySelector('.explorer-folder-thumbnail, img')
      if (!id || !icon) continue
      const { point, blocker } = inspect(control, icon)
      if (point) {
        targets.push({ id, ...point, surface: control, forFolder })
        visible.add(id)
        const window = control.closest(windowSelector)
        if (window) windowsWithTargets.add(window)
      } else if (blocker) blocked.push({ id, window: blocker, icon })
    }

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
          targets.push({ id: `${action.type}-portal`, ...point, surface: control, forFolder, windowAction: action })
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
        targets.push({ id: `window-${instance}`, ...point, surface: button, forFolder, windowAction: { type: 'close', instance } })
      } else if (blocker) addWindowTarget(blocker, button)
    }

    for (const item of blocked) {
      if (!visible.has(item.id)) addWindowTarget(item.window, item.icon)
    }
    return targets
  }

  const files = collectTargets('.shortcuts > [data-desktop-file], [data-explorer-file]', false)
  return [...files, ...collectTargets('[data-cat-folder]', true)]
}
