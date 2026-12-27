import { clamp, letterbox, nms, iou, original, type Region, type Size, type Box } from './geometry.ts'

// Pixel-edge coordinates. Mirror after rotating, fit the entire rotated view in the
// inference canvas, then map all four detection corners back through the inverse.
export type View = { angle: number; mirror?: boolean; shadows?: boolean }
export const upright: View = { angle: 0 }
export function viewTransform(t: Region, view: View, size = 640) {
  const a = (view.angle * Math.PI) / 180
  const c = Math.round(Math.cos(a) * 1e10) / 1e10,
    s = Math.round(Math.sin(a) * 1e10) / 1e10
  const w = Math.abs(c) * t.w + Math.abs(s) * t.h,
    h = Math.abs(s) * t.w + Math.abs(c) * t.h
  const { left, top, nw, nh, sx, sy } = letterbox({ w, h }, size)
  const sign = view.mirror ? -1 : 1
  const xx = (c * sign) / sx,
    xy = s / sy,
    yx = (-s * sign) / sx,
    yy = c / sy
  const ox = t.w / 2 - xx * (left + nw / 2) - xy * (top + nh / 2)
  const oy = t.h / 2 - yx * (left + nw / 2) - yy * (top + nh / 2)
  return { xx, xy, yx, yy, ox, oy, left, top, nw, nh }
}
const lift = Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * Math.pow(v / 255, 0.72)))
export function preprocess(data: ImageData, t: Region, view: View, size = 640) {
  const { xx, xy, yx, yy, ox, oy, left, top, nw, nh } = viewTransform(t, view, size)
  const plane = size * size,
    rgb = new Float32Array(plane * 3).fill(114 / 255),
    a = data.data
  for (let y = top; y < top + nh; y++) {
    const bx = ox + xy * (y + 0.5) + xx * 0.5,
      by = oy + yy * (y + 0.5) + yx * 0.5
    for (let x = left; x < left + nw; x++) {
      const rx = bx + x * xx,
        ry = by + x * yx
      if (rx < 0 || rx >= t.w || ry < 0 || ry >= t.h) continue
      const ax = clamp(rx - 0.5, 0, t.w - 1),
        ay = clamp(ry - 0.5, 0, t.h - 1)
      const x0 = Math.floor(ax),
        y0 = Math.floor(ay),
        u = ax - x0,
        v = ay - y0
      const p = 4 * ((y0 + t.y) * data.width + t.x + x0),
        dx = x0 < t.w - 1 ? 4 : 0,
        dy = y0 < t.h - 1 ? 4 * data.width : 0
      for (let k = 0; k < 3; k++) {
        const i = p + k
        const value = Math.round(
          (1 - v) * ((1 - u) * a[i] + u * a[i + dx]) + v * ((1 - u) * a[i + dy] + u * a[i + dy + dx]),
        )
        rgb[k * plane + y * size + x] = (view.shadows ? lift[value] : value) / 255
      }
    }
  }
  return rgb
}
export function decodeView(a: Float32Array, t: Region, work: Size, im: Size, view: View) {
  const n = 8400,
    { xx, xy, yx, yy, ox, oy } = viewTransform(t, view)
  const hits: Box[] = []
  if (a.length !== n * 5) throw Error('模型不兼容')
  for (let i = 0; i < n; i++) {
    const score = a[i + 4 * n]
    if (!(score >= 0.23 && score <= 1)) continue
    const x = a[i],
      y = a[i + n],
      w = a[i + 2 * n],
      h = a[i + 3 * n]
    if (!(w > 0 && h > 0 && w <= 800 && h <= 800)) continue
    const cx = ox + x * xx + y * xy,
      cy = oy + x * yx + y * yy
    if (cx < 0 || cx > t.w || cy < 0 || cy > t.h) continue
    const rw = (Math.abs(xx) * w + Math.abs(xy) * h) / 2,
      rh = (Math.abs(yx) * w + Math.abs(yy) * h) / 2
    const local = { x1: cx - rw, y1: cy - rh, x2: cx + rw, y2: cy + rh, score }
    // Discard partial heads seen only at an internal seam, never at the actual photo border.
    if (
      (t.x > 0 && local.x1 <= 2) ||
      (t.y > 0 && local.y1 <= 2) ||
      (t.x + t.w < work.w && local.x2 >= t.w - 2) ||
      (t.y + t.h < work.h && local.y2 >= t.h - 2)
    )
      continue
    const box = original(local, t, work, im)
    if (box) hits.push(box)
  }
  return nms(hits, 40)
}
export function related(a: Box, b: Box) {
  const inter =
    Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) *
    Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1))
  const area = (v: Box) => (v.x2 - v.x1) * (v.y2 - v.y1)
  return iou(a, b) > 0.38 || inter > 0.8 * Math.min(area(a), area(b))
}
// A translated window with the same scale and view is not independent
// evidence. Corroborate a weaker match at another zoom or mirror orientation.
export type Pass = { boxes: Box[]; view: View; scale: number }
export function mergeViews(passes: Pass[]) {
  const candidates = passes.flatMap(({ boxes, view, scale }, i) =>
    boxes.map((box) => ({ box, view, scale, i })),
  )
  const rank = ({ box, view }: (typeof candidates)[number]) =>
    box.score - (view.angle % 90 !== 0 ? 0.22 : 0) - (view.shadows ? 0.04 : 0)
  candidates.sort((a, b) => rank(b) - rank(a))
  const chosen: Box[] = []
  for (const { box, view, scale, i } of candidates) {
    if (chosen.some((b) => related(box, b))) continue
    const angled = view.angle % 90 !== 0
    const support = candidates.some((p) => {
      if (p.i === i || p.view.shadows || p.view.angle % 90 !== 0) return false
      // Quarter-turns must agree on a pose. Small deskews may agree with upright.
      if (p.view.angle !== (angled ? 0 : view.angle)) return false
      const independent = !!p.view.mirror !== !!view.mirror || p.scale !== scale || angled
      return independent && p.box.score >= (view.angle === 0 ? 0.28 : 0.4) && iou(box, p.box) > 0.35
    })
    // Tilted and lifted views are helpful for discovery but prone to false positives.
    // Prefer an unmodified view for the final crop when available.
    const strong = box.score >= (i === 0 ? 0.58 : view.angle === 0 && !view.shadows ? 0.77 : 0.82)
    const confirmed = box.score >= (view.angle !== 0 ? 0.67 : view.shadows ? 0.55 : 0.46) && support
    if (strong || confirmed) chosen.push(box)
    if (chosen.length >= 21) break
  }
  return chosen.sort((a, b) => b.score - a.score)
}
