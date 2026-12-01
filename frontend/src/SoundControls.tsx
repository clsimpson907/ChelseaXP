import { useId, useRef } from 'react'
import { useSoundControls } from './siteSounds'

export default function SoundControls({ below = false }: { below?: boolean }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const { muted, volume, updateSettings, playSound } = useSoundControls()

  return (
    <>
      <button className="sound-button" ref={trigger} type="button" popoverTarget={id}
        aria-label="Volume controls" title={muted ? 'Muted' : `Volume ${volume}%`}>
        <img src={muted || volume === 0 ? '/icons/mute.png' : '/icons/volume.png'} width="16" height="16" alt="" />
      </button>
      <div className="sound-popup" id={id} popover="auto" role="group" aria-label="Sound volume"
        onToggle={(event) => {
          if (event.newState !== 'open' || !trigger.current) return
          const popup = event.currentTarget
          const anchor = trigger.current.getBoundingClientRect()
          popup.style.left = `${Math.max(4, anchor.right - popup.offsetWidth)}px`
          popup.style.top = `${below ? anchor.bottom + 4 : Math.max(4, anchor.top - popup.offsetHeight - 4)}px`
        }}>
        <label className="sound-volume">
          Volume
          <input type="range" min="0" max="100" value={volume}
            onChange={(event) => updateSettings({ muted: false, volume: event.currentTarget.valueAsNumber })}
            onPointerUp={() => playSound('notify')}
            onKeyUp={(event) => {
              if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) {
                playSound('notify')
              }
            }} />
        </label>
        <label className="sound-mute">
          <input type="checkbox" checked={muted} onChange={(event) => updateSettings({ muted: event.currentTarget.checked })} />
          Mute
        </label>
      </div>
    </>
  )
}
