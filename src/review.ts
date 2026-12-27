import { original, clamp, nms, letterbox, type Box, type Region, type Size } from './geometry.ts'
import { related, mergeViews } from './views.ts'
import type { Detect } from './search.ts'
export type Animals = { cats: Box[]; dogs: Box[] }
export function animals(a: Float32Array, t: Region, im: Size): Animals {
  const n = 2100
  if (a.length !== n * 6) throw Error('模型不兼容')
  const { left, top, sx, sy } = letterbox(t, 320)
  const read = (label: number) => {
    const detections: Box[] = []
    for (let i = 0; i < n; i++) {
      const score = a[(4 + label) * n + i]
      if (!(score >= 0.22 && score <= 1)) continue
      const cx = (a[i] - left) / sx,
        cy = (a[n + i] - top) / sy,
        rx = a[2 * n + i] / sx / 2,
        ry = a[3 * n + i] / sy / 2
      const b = original({ x1: cx - rx, x2: cx + rx, y1: cy - ry, y2: cy + ry, score }, t, t, im)
      if (b) detections.push(b)
    }
    return nms(detections, 20)
  }
  return { cats: read(0), dogs: read(1) }
}
function covers(body: Box, head: Box) {
  const cx = (head.x1 + head.x2) / 2,
    cy = (head.y1 + head.y2) / 2
  return cx >= body.x1 && cx <= body.x2 && cy >= body.y1 && cy <= body.y2
}
// Only reject a head when the context model positively identifies a dog.
// A missing whole-body box is common for closeups and does not veto a head.
export function onDog(head: Box, { dogs, cats }: Animals) {
  const best = (group: Box[]) => Math.max(0, ...group.filter((b) => covers(b, head)).map((b) => b.score))
  const dog = best(dogs)
  // The specialist is more reliable on clear, tightly framed cat faces.
  return head.score < 0.8 && dog >= 0.5 && dog > best(cats) + 0.2
}
export async function review(
  detect: Detect,
  pixels: ImageData,
  im: Size,
  hits: Box[],
  context: Animals,
  status: (s: string) => void,
) {
  const out = hits.filter((h) => !onDog(h, context))
  const work = { w: pixels.width, h: pixels.height }
  const missing = context.cats
    .filter((cat) => cat.score >= 0.42 && !out.some((h) => covers(cat, h)))
    .slice(0, 6)
  for (const [i, cat] of missing.entries()) {
    // The auxiliary detector only proposes a region. Every returned rectangle
    // must have been predicted by the dedicated cat_head network.
    if (out.some((h) => covers(cat, h))) continue
    const kx = work.w / im.w,
      ky = work.h / im.h
    const span = Math.round(1.34 * Math.max((cat.x2 - cat.x1) * kx, (cat.y2 - cat.y1) * ky))
    if (span < 32 || span >= Math.max(work.w, work.h)) continue
    const w = Math.min(span, work.w),
      h = Math.min(span, work.h)
    const t = {
      w,
      h,
      x: clamp(Math.round(((cat.x1 + cat.x2) * kx - w) / 2), 0, work.w - w),
      y: clamp(Math.round(((cat.y1 + cat.y2) * ky - h) / 2), 0, work.h - h),
    }
    status('正在精细查找 ' + (i + 1) + '/' + missing.length + ' · 复核猫头')
    const passes = []
    for (const mirror of [false, true]) {
      const view = { angle: 0, mirror }
      const boxes = await detect(pixels, t, work, im, view)
      passes.push({ view, boxes, scale: span })
    }
    for (const b of mergeViews(passes)) {
      if (covers(cat, b) && !onDog(b, context) && !out.some((other) => related(other, b))) out.push(b)
    }
  }
  return out.slice(0, 21)
}
