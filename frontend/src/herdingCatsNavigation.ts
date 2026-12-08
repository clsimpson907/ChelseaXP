import type { RevealableFolder } from './virtualFileSystem'

export type SystemRoute = Record<RevealableFolder, boolean>

export function systemNavigationControl(area: HTMLElement, revealed: SystemRoute) {
  // Pick up from the Explorer windows already on screen, then fall back to Start.
  const windows = [...area.querySelectorAll<HTMLElement>('.app-window')]
    .sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))
  const explorers = windows.filter((window) => !window.hidden)
    .map((window) => window.querySelector<HTMLElement>('[data-cat-location]'))
  const system = explorers.find((view) => view?.dataset.catLocation === 'chelseaxp-system')
  const drive = explorers.find((view) => view?.dataset.catLocation === 'disk')
  const computer = explorers.find((view) => view?.dataset.catLocation === 'computer')
  const control = (container: Element | null | undefined, action: string) =>
    container?.querySelector<HTMLButtonElement>(`[data-cat-nav="${action}"]`)

  if (revealed.disk && system) return revealed['chelseaxp-system'] ? undefined : control(system, 'reveal-system')
  const shell = area.parentElement
  const menu = control(shell, 'my-computer')
  if (!system) {
    const minimized = windows.find((window) => window.hidden && window.querySelector('[data-cat-location="chelseaxp-system"]'))
    const task = minimized && shell?.querySelector<HTMLButtonElement>(`.task-button[aria-controls="${minimized.id}"]`)
    if (task) return menu ? control(shell, 'start') : task
  }
  if (menu) return menu
  if (drive) return control(drive, revealed.disk ? 'open-system' : 'reveal-drive')
  if (system) return control(system, 'up-to-drive')
  if (computer) return control(computer, 'open-drive')
  return control(shell, 'start')
}
