import WindowTitleBar from './WindowTitleBar'
import WindowControls from './WindowControls'
import { clamp, measureWindow, moveWindow, useWindowDrag, type WindowBounds } from './useWindowDrag'
import { useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode, RefObject } from 'react'

const standardMinWidth = 360
const explorerMinWidth = 136
const resizeEdges = ['n', 'e', 's', 'w', 'nw', 'ne', 'sw'] as const
type ResizeEdge = (typeof resizeEdges)[number] | 'se'
type Props = {
  id: string
  instance: number
  title: string
  icon: string
  desktop: RefObject<HTMLElement | null>
  bodyRef?: RefObject<HTMLDivElement | null>
  depth: number
  active: boolean
  hidden: boolean
  children: ReactNode
  onActivate: () => void
  onMinimize: () => void
  onClose: () => void
}

export default function DesktopWindow({
  id, instance, title, icon, desktop, bodyRef, depth, active, hidden, children, onActivate, onMinimize, onClose,
}: Props) {
  const isExplorerWindow = id === 'computer' || id === 'documents' || id === 'control'
  const panel = useRef<HTMLElement>(null)
  const [bounds, setBounds] = useState<WindowBounds | null>(null)
  const [maximized, setMaximized] = useState(false)
  const { begin, update, end } = useWindowDrag<'move' | ResizeEdge>({
    measure,
    canStart: () => !maximized && !panel.current?.querySelector('.xp-progress'),
    onDrag: (action, start, dx, dy) => {
      const workspace = desktop.current
      if (!workspace) return
      if (action === 'move') setBounds({ ...start, ...moveWindow(start, dx, dy, workspace) })
      else resize(start, dx, dy, action)
    },
  })

  function measure(): WindowBounds | undefined {
    return measureWindow(panel.current, desktop.current)
  }

  function resize(start: WindowBounds, dx: number, dy: number, edge: ResizeEdge) {
    const workspace = desktop.current
    if (!workspace) return

    const fromLeft = edge.includes('w')
    const fromTop = edge.includes('n')
    const right = start.x + start.width
    const bottom = start.y + start.height
    const maxWidth = fromLeft ? right : workspace.clientWidth - start.x
    const maxHeight = fromTop ? bottom : workspace.clientHeight - start.y
    const minWidth = id === 'computer' || id === 'documents' ? explorerMinWidth : standardMinWidth
    const width = fromLeft || edge.includes('e')
      ? clamp(start.width + (fromLeft ? -dx : dx), Math.min(minWidth, maxWidth), maxWidth)
      : start.width
    const height = fromTop || edge.includes('s')
      ? clamp(start.height + (fromTop ? -dy : dy), Math.min(220, maxHeight), maxHeight)
      : start.height

    setBounds({
      x: fromLeft ? right - width : start.x,
      y: fromTop ? bottom - height : start.y,
      width,
      height,
    })
  }

  function resizeWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.shiftKey ? 40 : 12
    const offsets = new Map([
      ['ArrowLeft', [-step, 0]], ['ArrowRight', [step, 0]],
      ['ArrowUp', [0, -step]], ['ArrowDown', [0, step]],
    ])
    const offset = offsets.get(event.key)
    const current = measure()
    if (!offset || !current) return
    event.preventDefault()
    resize(current, offset[0], offset[1], 'se')
  }

  return (
    <article
      id={`window-${instance}`}
      className={`window-frame app-window${active ? '' : ' app-window--inactive'}${maximized ? ' app-window--maximized' : ''}${id === 'about' && !bounds && !maximized ? ' app-window--fit-profile' : ''}`}
      data-window={id}
      aria-labelledby={`window-title-${instance}`}
      ref={panel}
      tabIndex={-1}
      hidden={hidden}
      onPointerDown={onActivate}
      onFocus={onActivate}
      onPointerUp={end}
      onPointerCancel={end}
      style={{
        zIndex: depth,
        ...(bounds && {
          left: `clamp(0px, ${bounds.x}px, calc(100% - min(${bounds.width}px, 100%)))`,
          top: `clamp(0px, ${bounds.y}px, calc(100% - min(${bounds.height}px, 100%)))`,
          width: `min(${bounds.width}px, 100%)`,
          height: `min(${bounds.height}px, 100%)`,
        }),
      }}
    >
      <WindowTitleBar title={title} titleId={`window-title-${instance}`} icon={icon}
        onPointerDown={(event) => begin(event, 'move')} onPointerMove={update} onLostPointerCapture={end}>
        <WindowControls title={title} maximized={maximized} onMinimize={onMinimize}
          onToggleMaximize={() => setMaximized(!maximized)} onClose={onClose} />
      </WindowTitleBar>
      <div ref={bodyRef} className={`window-body${id === 'about' ? ' window-body--profile' : isExplorerWindow ? ' window-body--explorer' : id === 'help' ? ' window-body--help' : ''}`}>
        {children}
      </div>
      {resizeEdges.map((edge) => (
        <div key={edge} className="window-resize-edge" data-edge={edge} aria-hidden="true"
          onPointerDown={(event) => begin(event, edge)} onPointerMove={update} onLostPointerCapture={end} />
      ))}
      <button
        type="button"
        className="window-resize"
        aria-label={`Resize ${title} using arrow keys`}
        title="Drag to resize, or use the arrow keys"
        onPointerDown={(event) => begin(event, 'se')}
        onPointerMove={update}
        onLostPointerCapture={end}
        onKeyDown={resizeWithKeyboard}
      />
    </article>
  )
}
