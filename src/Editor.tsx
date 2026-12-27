import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { Check, RotateCcw, X } from 'lucide-react'
import { frame, clamp, contain, type Crop, type Cap } from './geometry.ts'
import { encode, type Output, type Photo } from './images.ts'
import type { Draft } from './useProject.ts'

export function Preview({ out }: { out: Output }) {
  const [url, setUrl] = useState('')
  useLayoutEffect(() => {
    const u = URL.createObjectURL(out.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [out])
  return url ? (
    <img className="png" src={url} alt={'小猫头像，' + out.r + ' × ' + out.r + ' 像素'} />
  ) : null
}
type Props = { draft: Draft; photo: Photo; cap: Cap; close: (crop?: Crop, out?: Output) => void }
type Drag = { x: number; y: number; k: number; id: number; crop: Crop; handle: string }
export function Editor({ draft, photo, cap, close }: Props) {
  const [crop, setCrop] = useState(draft.item.crop)
  const [rev, setRev] = useState(0)
  const [ready, setReady] = useState<Output>(),
    [failed, setFailed] = useState(false)
  const drag = useRef<Drag | null>(null),
    area = useRef<HTMLDivElement>(null),
    seq = useRef(0)
  const [viewport, setViewport] = useState({ w: 1, h: 1 })
  const max = Math.ceil(Math.max(photo.w, photo.h) * 1.8)
  const vw = Math.max(crop.s, photo.w),
    vh = Math.max(crop.s, photo.h)
  // When a side overflows, the stage follows the virtual square and shows all padding.
  const shiftX = vw > photo.w ? -crop.x : 0,
    shiftY = vh > photo.h ? -crop.y : 0
  const layout = contain({ w: vw, h: vh }, viewport)
  const k = layout.w / vw
  const position = (x: number, y: number, w: number, h: number) => ({
    left: layout.x + (x + shiftX) * k,
    top: layout.y + (y + shiftY) * k,
    width: w * k,
    height: h * k,
  })
  useLayoutEffect(() => {
    const node = area.current!
    const refresh = () => setViewport({ w: node.clientWidth, h: node.clientHeight })
    const observer = new ResizeObserver(refresh)
    observer.observe(node)
    refresh()
    node.focus({ preventScroll: true })
    node.closest('section')?.scrollIntoView({ block: 'nearest' })
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    const key = ++seq.current
    const tick = requestAnimationFrame(() => {
      void encode(photo, crop, cap).then(
        (out) => {
          if (key === seq.current) setReady(out)
        },
        () => {
          if (key === seq.current) setFailed(true)
        },
      )
    })
    return () => {
      seq.current++
      cancelAnimationFrame(tick)
    }
  }, [crop, cap, photo, rev])
  function update(newCrop: Crop) {
    seq.current++
    setReady(undefined)
    setFailed(false)
    setCrop(frame(photo, newCrop))
  }
  function resize(s: number) {
    const size = clamp(Math.round(s), 1, max)
    update({ s: size, x: crop.x + (crop.s - size) / 2, y: crop.y + (crop.s - size) / 2 })
  }
  function begin(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const handle = (e.target as HTMLElement).dataset.handle || 'move'
    let start = crop
    if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'IMG') {
      const box = e.currentTarget.getBoundingClientRect()
      start = frame(photo, {
        s: crop.s,
        x: (e.clientX - box.left - layout.x) / k - shiftX - crop.s / 2,
        y: (e.clientY - box.top - layout.y) / k - shiftY - crop.s / 2,
      })
      update(start)
    }
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, k, crop: start, handle }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const dx = (e.clientX - d.x) / d.k,
      dy = (e.clientY - d.y) / d.k,
      { x, y, s } = d.crop
    if (d.handle === 'move') {
      update({ x: x + dx, y: y + dy, s })
      return
    }
    const west = d.handle.includes('w'),
      north = d.handle.includes('n')
    const size = clamp(Math.round(s + ((west ? -dx : dx) + (north ? -dy : dy)) / 2), 1, max)
    update({ s: size, x: x + (west ? s - size : 0), y: y + (north ? s - size : 0) })
  }
  return (
    <section
      className="editor"
      aria-label="调整正方形裁剪"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <div className="editor-head">
        <h3>{draft.fresh ? '手动框选' : '调整裁剪'}</h3>
        <span>{crop.s * k < 48 ? '拖动小框，用滑块缩放' : '拖动方框，拉动四角缩放'}</span>
      </div>
      <div className="editbody">
        <div
          ref={area}
          className="stage"
          tabIndex={0}
          role="group"
          aria-label="裁剪框，方向键移动，加减键缩放，按住 Shift 每次调整十像素"
          onPointerDown={begin}
          onPointerMove={move}
          onLostPointerCapture={() => (drag.current = null)}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 10 : 1
            if (['+', '=', '-'].includes(e.key)) {
              e.preventDefault()
              resize(crop.s + (e.key === '-' ? -step : step))
            }
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
            e.preventDefault()
            update({
              ...crop,
              x: crop.x + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0),
              y: crop.y + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0),
            })
          }}
        >
          <img
            alt="原图裁剪区"
            draggable={false}
            src={photo.url}
            style={position(0, 0, photo.w, photo.h)}
          />
          <div
            className={crop.s * k < 48 ? 'box compact' : 'box'}
            style={position(crop.x, crop.y, crop.s, crop.s)}
          >
            {['nw', 'ne', 'sw', 'se'].map((c) => (
              <i key={c} data-handle={c} className={c} />
            ))}
          </div>
        </div>
        <div className="live">
          {ready ? (
            <>
              <Preview out={ready} />
              <small>
                预览 · 文件为 {ready.r} × {ready.r}
              </small>
            </>
          ) : failed ? (
            <>
              <span>小图暂时没能生成，请重新试试。</span>
              <button
                onClick={() => {
                  setFailed(false)
                  setRev((r) => r + 1)
                }}
              >
                重试
              </button>
            </>
          ) : (
            <small>正在整理小头像…</small>
          )}
        </div>
      </div>
      <div className="glass editbar">
        <label>
          边长{' '}
          <input
            aria-label="裁剪边长"
            type="number"
            min={1}
            max={max}
            value={crop.s}
            onFocus={(e) => e.target.select()}
            onChange={(e) => resize(Number(e.target.value))}
          />{' '}
          px
        </label>
        <input
          aria-label="缩放裁剪框"
          type="range"
          min={1}
          max={max}
          value={crop.s}
          onChange={(e) => resize(Number(e.target.value))}
        />
        <button title="重置" aria-label="重置裁剪框" onClick={() => update(draft.item.crop)}>
          <RotateCcw />
        </button>
        <button onClick={() => close()}>
          <X />
          取消
        </button>
        <button disabled={!ready} className="primary" onClick={() => close(crop, ready)}>
          <Check />
          确认
        </button>
      </div>
    </section>
  )
}
