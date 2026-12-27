import cues from './cues.json'
type State = { safeArea: Record<'top' | 'bottom' | 'left' | 'right', number> }
type Toy = {
  isSupport: (name: string) => Promise<boolean>
  getContainerState: () => Promise<State>
  onContainerChange: (f: (v: State) => void) => () => void
  saveImageToAlbum: (p: { base64Data: string; hintMsg: string }) => Promise<unknown>
}
declare global {
  interface Window {
    toy?: Toy
  }
}
let album: Toy | undefined
export function connect(onReady: () => void) {
  if (!__TOY__) return
  let stop: (() => void) | undefined,
    active = true
  function update(state: State) {
    if (!active || !state?.safeArea) return
    for (const [key, n] of Object.entries(state.safeArea)) {
      if (['top', 'bottom', 'left', 'right'].includes(key) && Number.isFinite(n))
        document.documentElement.style.setProperty('--safe-' + key, Math.max(0, n) + 'px')
    }
  }
  const init = () => {
    const sdk = window.toy
    if (!sdk || !active) return
    const support = async (key: string) => {
      try {
        return await sdk.isSupport(key)
      } catch {
        return false
      }
    }
    void support('saveImageToAlbum').then((ok) => {
      if (ok && active) {
        album = sdk
        onReady()
      }
    })
    void support('onContainerChange')
      .then((ok) => {
        if (ok && active) stop = sdk.onContainerChange(update)
      })
      .catch(() => {})
    void support('getContainerState')
      .then(async (ok) => {
        if (ok && active) update(await sdk.getContainerState())
      })
      .catch(() => {})
  }
  const script = document.getElementById('toySDK')
  if (window.toy) init()
  else script?.addEventListener('load', init, { once: true })
  return () => {
    active = false
    stop?.()
    script?.removeEventListener('load', init)
  }
}
export async function saveToAlbum(blob: Blob) {
  if (!album) throw Error()
  const base64Data = await new Promise<string>((ok, fail) => {
    const f = new FileReader()
    f.onload = () => ok(String(f.result))
    f.onerror = fail
    f.readAsDataURL(blob)
  })
  await album.saveImageToAlbum({ base64Data, hintMsg: '将这张图片保存到系统相册' })
}
let audio: AudioContext | undefined, pending: Promise<AudioBuffer> | undefined
let muted = false
export function sound(enable: boolean) {
  muted = !enable
  if (enable) play(0)
  else void audio?.suspend().catch(() => {})
}
export function play(cue: 0 | 1 | 2) {
  if (muted || document.hidden) return
  try {
    const ac = (audio ??= new AudioContext())
    if (ac.state !== 'running') void ac.resume().catch(() => {})
    pending ??= fetch('./sounds.wav')
      .then((r) => r.arrayBuffer())
      .then((b) => ac.decodeAudioData(b))
    void pending
      .then((buffer) => {
        if (muted || document.hidden || ac.state !== 'running') return
        const src = ac.createBufferSource(),
          gain = ac.createGain()
        src.buffer = buffer
        gain.gain.value = cue === 2 ? 0.21 : 0.28
        src.connect(gain).connect(ac.destination)
        src.start(0, cues[cue][0], cues[cue][1])
      })
      .catch(() => {
        pending = undefined
      })
  } catch {
    /* Photos and export remain available without audio. */
  }
}
