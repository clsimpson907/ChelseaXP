import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

const soundNames = ['startup', 'critical', 'explore', 'notify', 'exclamation'] as const
type SoundName = (typeof soundNames)[number]
type Settings = { muted: boolean; volume: number }
type SoundEngine = { context: AudioContext; gain: GainNode; clips: Map<SoundName, Promise<AudioBuffer>> }

function loadClip(engine: SoundEngine, name: SoundName) {
  const cached = engine.clips.get(name)
  if (cached) return cached

  const clip = fetch(`/sounds/${name}.mp3`).then(async (response) => {
    if (!response.ok) throw new Error('Sound could not be loaded')
    return engine.context.decodeAudioData(await response.arrayBuffer())
  }).catch((error) => {
    engine.clips.delete(name)
    throw error
  })
  engine.clips.set(name, clip)
  return clip
}

export function useSiteSounds() {
  const [settings, setSettings] = useState<Settings>({ muted: true, volume: 70 })
  const current = useRef(settings)
  const engine = useRef<SoundEngine>(null)

  useEffect(() => () => {
    const active = engine.current
    engine.current = null
    if (active) void active.context.close().catch(() => {})
  }, [])

  function updateSettings(changes: Partial<Settings>) {
    const previous = current.current
    const next = { ...previous, ...changes }
    current.current = next
    setSettings(next)

    // The volume control supplies the user gesture browsers need before audio can start.
    let active = engine.current
    if (!next.muted && !active && typeof AudioContext !== 'undefined') {
      const context = new AudioContext()
      const gain = context.createGain()
      gain.connect(context.destination)
      active = { context, gain, clips: new Map() }
      engine.current = active
    }
    if (!active) return

    active.gain.gain.setValueAtTime(next.muted ? 0 : next.volume / 100, active.context.currentTime)
    if (previous.muted && !next.muted) {
      void active.context.resume().catch(() => {})
      for (const name of soundNames) void loadClip(active, name).catch(() => {})
    }
  }

  const playSound = useCallback((name: SoundName) => {
    const active = engine.current
    if (!active || current.current.muted || current.current.volume === 0) return

    let cancelled = false
    let source: AudioBufferSourceNode | undefined
    // Mute or dialog dismissal can happen while the clip is still loading.
    void Promise.all([loadClip(active, name), active.context.resume()]).then(([buffer]) => {
      if (cancelled || engine.current !== active || current.current.muted || current.current.volume === 0) return
      const clip = active.context.createBufferSource()
      clip.buffer = buffer
      clip.connect(active.gain)
      clip.onended = () => { clip.disconnect(); source = undefined }
      clip.start()
      source = clip
    }).catch(() => {})

    return () => {
      cancelled = true
      source?.stop()
    }
  }, [])

  return { ...settings, updateSettings, playSound }
}

export const SiteSoundContext = createContext<ReturnType<typeof useSiteSounds> | null>(null)

export function useSoundControls() {
  const settings = useContext(SiteSoundContext)
  if (!settings) throw new Error('Sound controls require the ChelseaXP shell')
  return settings
}

export function useDialogSound(name?: SoundName) {
  const { playSound } = useSoundControls()

  useEffect(() => {
    if (!name) return
    let dismissed = false
    let stop: (() => void) | undefined
    // Start after Strict Mode's initial setup and cleanup have settled.
    queueMicrotask(() => { if (!dismissed) stop = playSound(name) })
    return () => {
      dismissed = true
      stop?.()
    }
  }, [name, playSound])
}
