import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import PictureControls from './PictureControls'
import type { ViewerPhoto } from './PictureViewer'

const slideInterval = 3000

export default function PictureSlideshow({ photo, multiplePhotos, onNavigate, onClose }: {
  photo: ViewerPhoto
  multiplePhotos: boolean
  onNavigate: (step: number) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [playing, setPlaying] = useState(true)
  const [unavailable, setUnavailable] = useState<string>()

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  const advance = useEffectEvent(() => onNavigate(1))
  useEffect(() => {
    if (!playing || !multiplePhotos) return
    const timer = window.setTimeout(() => advance(), slideInterval)
    return () => window.clearTimeout(timer)
  }, [photo.id, playing, multiplePhotos])

  return (
    <dialog className="picture-slideshow" aria-label="Picture Slideshow" ref={dialog} onClose={onClose}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          onNavigate(event.key === 'ArrowLeft' ? -1 : 1)
        }
      }}>
      <PictureControls className="picture-slideshow-toolbar" label="Slideshow controls" groups={[
        [
          { icon: 'play', label: 'Play', action: () => setPlaying(true), pressed: playing },
          { icon: 'pause', label: 'Pause', action: () => setPlaying(false), pressed: !playing },
        ],
        [
          { icon: 'previous', label: 'Previous Image', action: () => onNavigate(-1) },
          { icon: 'next', label: 'Next Image', action: () => onNavigate(1) },
        ],
        [{ icon: 'close', label: 'Close Slideshow', action: () => dialog.current?.close() }],
      ]} />
      {unavailable === photo.id ? <p role="status">This picture could not be loaded.</p>
        : <button className="picture-slideshow-photo" type="button" aria-label="Show next photo" onClick={() => onNavigate(1)}>
          <img key={photo.id} src={photo.src} alt={photo.name} draggable={false}
            referrerPolicy="no-referrer" onError={() => setUnavailable(photo.id)} />
        </button>}
    </dialog>
  )
}
