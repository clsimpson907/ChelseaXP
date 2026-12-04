import { useRef, type PointerEvent } from 'react'

export type WindowBounds = { x: number; y: number; width: number; height: number }
type Drag<Action> = { action: Action; pointer: number; x: number; y: number; bounds: WindowBounds }

export function measureWindow(element: Element | null, area?: HTMLElement | null): WindowBounds | undefined {
  if (!element || area === null) return
  const bounds = element.getBoundingClientRect()
  const origin = area?.getBoundingClientRect()
  return { x: bounds.left - (origin?.left ?? 0), y: bounds.top - (origin?.top ?? 0), width: bounds.width, height: bounds.height }
}

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(value, maximum))
}

export function moveWindow(start: WindowBounds, dx: number, dy: number, area: HTMLElement) {
  return {
    x: clamp(start.x + dx, 0, area.clientWidth - start.width),
    y: clamp(start.y + dy, 0, area.clientHeight - start.height),
  }
}

export function useWindowDrag<Action extends string>({ measure, canStart = () => true, onDrag }: {
  measure: () => WindowBounds | undefined
  canStart?: () => boolean
  onDrag: (action: Action, start: WindowBounds, dx: number, dy: number) => void
}) {
  const drag = useRef<Drag<Action> | null>(null)

  function begin(event: PointerEvent<HTMLElement>, action: Action) {
    if (event.button !== 0 || drag.current || !canStart()) return
    if (action === 'move' && (event.target as Element).closest('button')) return
    const bounds = measure()
    if (!bounds) return

    // Keep the starting bounds for this drag so reversing direction doesn't accumulate error.
    drag.current = { action, pointer: event.pointerId, x: event.clientX, y: event.clientY, bounds }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function update(event: PointerEvent<HTMLElement>) {
    const start = drag.current
    if (start?.pointer !== event.pointerId) return
    onDrag(start.action, start.bounds, event.clientX - start.x, event.clientY - start.y)
  }

  function end(event: PointerEvent<HTMLElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = null
  }

  return { begin, update, end, isDragging: () => drag.current !== null }
}
