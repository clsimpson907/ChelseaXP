import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import PictureControls, { type PictureCommand } from './PictureControls'
import PictureSlideshow from './PictureSlideshow'

export type ViewerPhoto = { id: string; name: string; src: string }
type Size = { width: number; height: number }

const stagePadding = 16
const zoomStep = 1.25
const maxZoom = 8

export default function PictureViewer({ photos, initialIndex, active, onPhotoChange }: {
  photos: ViewerPhoto[]
  initialIndex: number
  active: boolean
  onPhotoChange: (name: string) => void
}) {
  const [index, setIndex] = useState(initialIndex)
  const [imageSize, setImageSize] = useState<Size | null>(null)
  const [viewportSize, setViewportSize] = useState<Size>({ width: 0, height: 0 })
  const [unavailable, setUnavailable] = useState(false)
  const [zoom, setZoom] = useState<number | null>(null)
  const [quarterTurns, setQuarterTurns] = useState(0)
  const [slideshow, setSlideshow] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const photo = photos[index]

  useLayoutEffect(() => {
    const pane = viewport.current
    if (!pane) return
    const measure = () => setViewportSize((current) => {
      const { clientWidth: width, clientHeight: height } = pane
      return width === current.width && height === current.height ? current : { width, height }
    })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])

  const width = imageSize?.width ?? 0
  const height = imageSize?.height ?? 0
  const sideways = quarterTurns % 2 !== 0
  const rotatedWidth = sideways ? height : width
  const rotatedHeight = sideways ? width : height
  const ready = Boolean(width && height)
  const fit = ready ? Math.min(1,
    Math.max(1, viewportSize.width - stagePadding) / rotatedWidth,
    Math.max(1, viewportSize.height - stagePadding) / rotatedHeight,
  ) : 1
  // Fit follows the viewport as you resize. A manual zoom keeps the chosen scale.
  const scale = zoom ?? fit
  const minZoom = Math.min(.05, fit)
  const stageWidth = Math.ceil(rotatedWidth * scale) + stagePadding
  const stageHeight = Math.ceil(rotatedHeight * scale) + stagePadding

  useLayoutEffect(() => {
    const pane = viewport.current
    if (!pane) return
    pane.scrollTo((pane.scrollWidth - pane.clientWidth) / 2, (pane.scrollHeight - pane.clientHeight) / 2)
  }, [index, stageWidth, stageHeight])

  function navigate(step: number) {
    const next = (index + step + photos.length) % photos.length
    if (next === index) return
    setIndex(next)
    setImageSize(null)
    setUnavailable(false)
    setZoom(null)
    setQuarterTurns(0)
    onPhotoChange(photos[next].name)
  }

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !(event.target instanceof Node) || !viewport.current?.closest('.app-window')?.contains(event.target)) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      navigate(event.key === 'ArrowLeft' ? -1 : 1)
    }
  })
  useEffect(() => {
    if (!active || slideshow) return
    const onKeyDown = (event: KeyboardEvent) => handleKey(event)
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active, slideshow])

  const groups: PictureCommand[][] = [
    [
      { icon: 'previous', label: 'Previous Image', action: () => navigate(-1) },
      { icon: 'next', label: 'Next Image', action: () => navigate(1) },
    ],
    [
      { icon: 'best-fit', label: 'Best Fit', action: () => setZoom(null), pressed: zoom === null, disabled: !ready },
      { icon: 'actual-size', label: 'Actual Size', action: () => setZoom(1), pressed: zoom === 1, disabled: !ready },
      { icon: 'slideshow', label: 'Start Slideshow', action: () => setSlideshow(true) },
    ],
    [
      { icon: 'zoom-in', label: 'Zoom In', action: () => setZoom(Math.min(maxZoom, scale * zoomStep)), disabled: !ready || scale >= maxZoom },
      { icon: 'zoom-out', label: 'Zoom Out', action: () => setZoom(Math.max(minZoom, scale / zoomStep)), disabled: !ready || scale <= minZoom },
    ],
    [
      { icon: 'rotate-left', label: 'Rotate Left', action: () => setQuarterTurns((current) => (current + 3) % 4), disabled: !ready },
      { icon: 'rotate-right', label: 'Rotate Right', action: () => setQuarterTurns((current) => (current + 1) % 4), disabled: !ready },
    ],
  ]

  return (
    <section className="picture-viewer" aria-label="Picture">
      <div className="picture-viewer-viewport" ref={viewport}>
        <div className="picture-viewer-stage" style={zoom === null ? undefined : { width: stageWidth, height: stageHeight }}>
          {unavailable ? <p role="status">This picture could not be loaded.</p>
            : <img key={photo.id} src={photo.src} alt={photo.name} draggable={false} referrerPolicy="no-referrer"
              onLoad={({ currentTarget }) => setImageSize({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })}
              onError={() => { setImageSize(null); setUnavailable(true) }}
              style={{ visibility: ready ? undefined : 'hidden', width: width * scale, height: height * scale,
                transform: `translate(-50%, -50%) rotate(${quarterTurns * 90}deg)` }} />}
        </div>
      </div>
      <PictureControls className="picture-viewer-toolbar" label="Picture controls" groups={groups} />
      {slideshow && <PictureSlideshow photo={photo} multiplePhotos={photos.length > 1}
        onNavigate={navigate} onClose={() => setSlideshow(false)} />}
    </section>
  )
}
