import { useState } from 'react'

export default function PictureViewer({ name, src }: { name: string; src: string }) {
  const [unavailable, setUnavailable] = useState(false)

  return (
    <section className="picture-viewer" aria-label="Picture">
      {unavailable ? <p role="status">This picture could not be loaded.</p>
        : <img src={src} alt={name} draggable={false} referrerPolicy="no-referrer"
          onError={() => setUnavailable(true)} />}
    </section>
  )
}
