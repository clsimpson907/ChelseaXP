import { useEffect, useId, useRef, useState, type KeyboardEventHandler, type ReactNode, type RefObject } from 'react'
import WindowControls from './WindowControls'
import WindowTitleBar from './WindowTitleBar'
import { measureWindow, moveWindow, useWindowDrag, type WindowBounds } from './useWindowDrag'

export default function DialogFrame({ title, descriptionId, initialFocus, onClose, onKeyDown, onHelp, className, children }: {
  title: string
  className?: string
  descriptionId?: string
  initialFocus?: RefObject<HTMLElement | null>
  onClose: () => void
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>
  onHelp?: () => void
  children: ReactNode
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [position, setPosition] = useState<Pick<WindowBounds, 'x' | 'y'> | null>(null)
  const { begin, update, end } = useWindowDrag<'move'>({
    measure: () => measureWindow(dialog.current),
    onDrag: (_action, start, dx, dy) => setPosition(moveWindow(start, dx, dy, document.documentElement)),
  })

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    initialFocus?.current?.focus({ preventScroll: true })
    return () => element?.close()
  }, [initialFocus])

  useEffect(() => {
    function keepInView() {
      const bounds = measureWindow(dialog.current)
      if (!bounds) return
      setPosition((current) => current && moveWindow(bounds, 0, 0, document.documentElement))
    }

    window.addEventListener('resize', keepInView)
    return () => window.removeEventListener('resize', keepInView)
  }, [])

  return (
    <dialog ref={dialog} className={`window-frame modal-window${className ? ' ' + className : ''}`} aria-labelledby={titleId}
      style={position ? { inset: 'auto', left: position.x, top: position.y, margin: 0 } : undefined}
      onPointerUp={end} onPointerCancel={end}
      aria-describedby={descriptionId} onKeyDown={onKeyDown} onCancel={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }}>
      <WindowTitleBar title={title} titleId={titleId}
        onPointerDown={(event) => begin(event, 'move')} onPointerMove={update} onLostPointerCapture={end}>
        <WindowControls title={title} closeLabel="Close dialog" onHelp={onHelp} onClose={onClose} />
      </WindowTitleBar>
      {children}
    </dialog>
  )
}
