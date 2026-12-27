import { useEffect, useRef, useState } from 'react'
import type { Profile } from './profile.ts'
import { embedded } from './portable.ts'
import { related } from './views.ts'
import { square, type Cap, type Box, type Crop } from './geometry.ts'
import { encode, loadPhoto, workPixels, type Output, type Photo } from './images.ts'
import { play } from './platform.ts'

export type Entry = {
  id: number
  requestId: number
  index: number
  revision: number
  profile?: Profile
  box?: Box
  crop: Crop
  adjusted: boolean
  output?: Output
  error?: boolean
}
export type Draft = { item: Entry; fresh: boolean; session: number }
export function useProject() {
  const [photo, setPhoto] = useState<Photo>()
  const [entries, setEntries] = useState<Entry[]>([])
  const [status, setStatus] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const [draft, setDraft] = useState<Draft>()
  const [cap, setCap] = useState<Cap>(128),
    [margin, setMargin] = useState(0.12)
  const worker = useRef<Worker | null>(null),
    running = useRef(false),
    request = useRef(0),
    serial = useRef(0),
    next = useRef(0)
  const returnTo = useRef<HTMLElement | null>(null)
  const settings = useRef({ cap, margin })
  const lastFile = useRef<File | null>(null)
  const delayedFocus = useRef(0)
  function stop() {
    worker.current?.terminate()
    worker.current = null
    running.current = false
  }
  useEffect(
    () => () => {
      stop()
      request.current++
      cancelAnimationFrame(delayedFocus.current)
    },
    [],
  )
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url)
    },
    [photo],
  )
  function scan(p: Photo, fine: boolean) {
    if (running.current) stop()
    setStatus('正在寻找小猫头…')
    setNotice('')
    setError('')
    const id = p.requestId
    function fail(s: string) {
      if (request.current !== id) return
      stop()
      setStatus('')
      setError(s)
    }
    try {
      const pack = worker.current ? undefined : embedded()
      const w = (worker.current ??= new Worker(new URL('./detect.worker.ts', import.meta.url), {
        type: 'module',
      }))
      running.current = true
      w.onmessage = ({ data }) => {
        if (id !== request.current || data.id !== id || w !== worker.current) return
        if (data.error) {
          fail(data.error)
          return
        }
        if (data.status) {
          setStatus(data.status)
          return
        }
        const hits: Box[] = data.boxes
        running.current = false
        setStatus('')
        const fresh = hits.filter(
          (b) => !entries.some((e) => e.requestId === id && e.box && related(e.box, b)),
        )
        const count = entries.filter((e) => e.requestId === id).length
        const additions = fresh.slice(0, 20 - count).map((box) => ({
          id: ++serial.current,
          index: ++next.current,
          requestId: id,
          box,
          profile: data.profiles?.[hits.indexOf(box)],
          adjusted: false,
          revision: ++serial.current,
          crop: square(p, box, settings.current.margin),
        }))
        if (additions.length) {
          setEntries((old) => [...old, ...additions])
          play(2)
        }
        setNotice(
          count + fresh.length >= 20
            ? '最多保留 20 个结果，请先删除不需要的小图。'
            : !hits.length
              ? '暂时没找到小猫头。猫咪躲得太好啦，这次不评分。可以手动框选，或换张近照再试。'
              : !fresh.length
                ? '精细查找完成，没有找到更多小猫头。'
                : '',
        )
      }
      w.onerror = () => {
        if (w === worker.current) fail('识别服务启动失败，请重试或手动框选。')
      }
      const pixels = workPixels(p)
      w.postMessage(
        { id, pixels, pack, im: { w: p.w, h: p.h }, fine, base: new URL('./', document.baseURI).href },
        [
          pixels.data.buffer,
          ...(pack
            ? [
                pack.weights,
                pack.wasm,
                ...(pack.breed ? [pack.breed] : []),
                ...(pack.animals ? [pack.animals] : []),
              ]
            : []),
        ],
      )
    } catch {
      fail('识别服务启动失败，请重试或手动框选。')
    }
  }
  async function open(file: File) {
    const id = ++request.current
    lastFile.current = file
    next.current = 0
    cancelAnimationFrame(delayedFocus.current)
    if (running.current) stop()
    setDraft(undefined)
    setEntries([])
    setPhoto(undefined)
    setError('')
    setNotice('')
    setStatus('正在读取照片…')
    try {
      const p = await loadPhoto(file, id)
      if (request.current !== id) {
        URL.revokeObjectURL(p.url)
        return
      }
      setPhoto(p)
      scan(p, false)
    } catch (e) {
      if (request.current === id) {
        setStatus('')
        setError((e as Error).message)
      }
    }
  }
  function cancel() {
    stop()
    setStatus('')
    setNotice('已取消查找，可以手动框选或重新查找。')
  }
  function change(size: Cap, m: number) {
    settings.current = { cap: size, margin: m }
    setCap(size)
    setMargin(m)
    const revision = ++serial.current
    setEntries((prev) =>
      prev.map((e) => {
        const auto = e.box && !e.adjusted
        if (size === cap && !auto) return e
        return {
          ...e,
          revision,
          crop: auto ? square(photo!, e.box!, m) : e.crop,
          output: undefined,
          error: false,
        }
      }),
    )
  }
  // Every encode operates on one exact request, result and revision. Commits cannot resurrect removed entries.
  const active = useRef(new Set<string>())
  useEffect(() => {
    if (!photo) return
    for (const e of entries) {
      const key = [e.requestId, e.id, e.revision].join('-')
      if (e.output || e.error || active.current.has(key)) continue
      active.current.add(key)
      const save = (output?: Output) => {
        active.current.delete(key)
        if (request.current !== e.requestId) return
        setEntries((prev) =>
          prev.map((a) =>
            a.requestId === e.requestId && a.id === e.id && a.revision === e.revision
              ? { ...a, output, error: !output }
              : a,
          ),
        )
      }
      void encode(photo, e.crop, cap).then(save, () => save())
    }
  }, [entries, photo, cap])
  function edit(button: HTMLElement, e?: Entry) {
    if (!photo || (!e && entries.length >= 20)) return
    if (running.current) cancel()
    cancelAnimationFrame(delayedFocus.current)
    setNotice('')
    returnTo.current = button
    const s = Math.max(1, Math.round(Math.min(photo.w, photo.h) * 0.68))
    const item = e ?? {
      requestId: photo.requestId,
      id: ++serial.current,
      index: next.current + 1,
      revision: ++serial.current,
      adjusted: false,
      crop: { s, x: (photo.w - s) / 2, y: (photo.h - s) / 2 },
    }
    setDraft({ item, session: ++serial.current, fresh: !e })
  }
  function close(crop?: Crop, output?: Output) {
    if (!draft) return
    const revision = ++serial.current
    if (crop && output) {
      const e = { ...draft.item, crop, output, adjusted: true, revision, error: false }
      if (draft.fresh) next.current++
      setEntries((old) => (draft.fresh ? [...old, e] : old.map((a) => (a.id === e.id ? e : a))))
      play(2)
    }
    setDraft(undefined)
    delayedFocus.current = requestAnimationFrame(() => {
      const target = returnTo.current?.isConnected
        ? returnTo.current
        : document.getElementById('results-title')
      target?.focus()
    })
  }
  function retry(e: Entry) {
    const revision = ++serial.current
    setEntries((old) =>
      old.map((a) => (a.id === e.id ? { ...a, error: false, output: undefined, revision } : a)),
    )
  }
  function remove(e: Entry) {
    if (draft?.item.id === e.id) close()
    setEntries((old) => old.filter((a) => a.id !== e.id))
    setNotice('')
    document.getElementById('results-title')?.focus({ preventScroll: true })
  }
  return {
    photo,
    entries,
    status,
    notice,
    error,
    draft,
    cap,
    margin,
    open,
    edit,
    close,
    change,
    remove,
    retry,
    cancel,
    search: () => photo && scan(photo, true),
    retryScan: () => {
      if (draft) close()
      if (photo) scan(photo, false)
      else if (lastFile.current) void open(lastFile.current)
    },
  }
}
export type Project = ReturnType<typeof useProject>
