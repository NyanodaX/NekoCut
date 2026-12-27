export type Size = { w: number; h: number }
export type Region = Size & { x: number; y: number }
export type Box = { x1: number; y1: number; x2: number; y2: number; score: number }
export type Crop = { x: number; y: number; s: number }
export type Cap = 64 | 128
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export function workSize({ w, h }: Size): Size {
  const k = Math.min(1, 1920 / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}
export function contain(im: Size, area: Size): Region {
  const k = Math.min(area.w / im.w, area.h / im.h),
    w = im.w * k,
    h = im.h * k
  return { w, h, x: (area.w - w) / 2, y: (area.h - h) / 2 }
}
export function frame({ w, h }: Size, { x, y, s }: Crop): Crop {
  if (![w, h, x, y, s].every(Number.isFinite) || Math.min(w, h, s) < 1) throw Error('无效裁剪范围')
  const fit = (pos: number, d: number) => clamp(pos, Math.min(0, d - s), Math.max(0, d - s))
  return { x: fit(x, w), y: fit(y, h), s }
}
export function square(im: Size, b: Box, margin: number): Crop {
  const s = Math.ceil(Math.max(b.x2 - b.x1, b.y2 - b.y1) * (1 + 2 * clamp(margin, 0, 0.4)))
  return frame(im, { x: (b.x1 + b.x2 - s) / 2, y: (b.y1 + b.y2 - s) / 2, s })
}
export function side(s: number, cap: Cap) {
  if (!Number.isFinite(s) || s < 1) throw Error('无效尺寸')
  return Math.min(cap, Math.floor(s))
}
export function letterbox({ w, h }: Size, side = 640) {
  const k = side / Math.max(w, h),
    nw = Math.max(1, Math.round(w * k)),
    nh = Math.max(1, Math.round(h * k))
  return {
    nw,
    nh,
    left: Math.floor((side - nw) / 2),
    top: Math.floor((side - nh) / 2),
    sx: nw / w,
    sy: nh / h,
  }
}
export function original(b: Box, t: Region, work: Size, im: Size): Box | null {
  const fx = (v: number) => ((clamp(v, 0, t.w) + t.x) * im.w) / work.w
  const fy = (v: number) => ((clamp(v, 0, t.h) + t.y) * im.h) / work.h
  const x1 = fx(b.x1),
    x2 = fx(b.x2),
    y1 = fy(b.y1),
    y2 = fy(b.y2)
  if (!Object.values(b).every(Number.isFinite) || x2 <= x1 || y2 <= y1) return null
  return { x1, x2, y1, y2, score: b.score }
}
function starts(d: number, tile: number) {
  const list = [0],
    step = Math.max(1, Math.floor(tile * 0.8))
  while (list.at(-1)! < d - tile) list.push(Math.min(d - tile, list.at(-1)! + step))
  return list
}
export function tiles(im: Size): Region[] {
  const w = Math.min(960, im.w),
    h = Math.min(960, im.h)
  return starts(im.h, h).flatMap((y) => starts(im.w, w).map((x) => ({ x, y, w, h })))
}
export function iou(a: Box, b: Box) {
  const w = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1))
  const h = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1))
  return (w * h) / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - w * h)
}
export function nms(boxes: Box[], limit = 100) {
  const out: Box[] = []
  for (const b of boxes
    .filter((b) => Object.values(b).every(Number.isFinite) && b.x2 > b.x1 && b.y2 > b.y1)
    .sort((a, b) => b.score - a.score)
    .slice(0, 500)) {
    if (!out.some((a) => iou(a, b) > 0.5)) out.push(b)
    if (out.length >= limit) break
  }
  return out
}
export function decode(a: Float32Array, t: Region, work: Size, im: Size) {
  const n = 8400,
    { left, top, sx, sy } = letterbox(t),
    out: Box[] = []
  if (a.length !== 5 * n) throw Error('模型不兼容')
  for (let i = 0; i < n; i++) {
    const score = a[i + 4 * n]
    if (!(score >= 0.35 && score <= 1)) continue
    const x = (a[i] - left) / sx,
      y = (a[i + n] - top) / sy,
      hw = a[i + 2 * n] / (2 * sx),
      hh = a[i + 3 * n] / (2 * sy)
    const b = original({ x1: x - hw, y1: y - hh, x2: x + hw, y2: y + hh, score }, t, work, im)
    if (b) out.push(b)
  }
  return nms(out)
}
