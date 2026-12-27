import { mergeViews, upright, type View, type Pass } from './views.ts'
import type { Box, Region, Size } from './geometry.ts'

export type Detect = (data: ImageData, t: Region, work: Size, im: Size, view: View) => Promise<Box[]>

// Half-size windows retain small features. Distribute the overlap evenly,
// so a head near the middle won't straddle two adjacent tiles.
export function windows({ w, h }: Size) {
  const edge = Math.max(320, Math.ceil(Math.max(w, h) / 2))
  const tw = Math.min(w, edge),
    th = Math.min(h, edge)
  const offsets = (d: number, len: number) => {
    const n = Math.ceil((d - len) / (0.75 * len))
    return n === 0 ? [0] : Array.from({ length: n + 1 }, (_, i) => Math.round(((d - len) * i) / n))
  }
  const center = { x: Math.round((w - tw) / 2), y: Math.round((h - th) / 2), w: tw, h: th }
  const rest = offsets(h, th)
    .flatMap((y) => offsets(w, tw).map((x) => ({ x, y, w: tw, h: th })))
    .filter((t) => t.x !== center.x || t.y !== center.y)
  return { center, rest }
}
export async function search(
  detect: Detect,
  data: ImageData,
  im: Size,
  fine: boolean,
  status: (s: string) => void,
) {
  const work = { w: data.width, h: data.height },
    full = { ...work, x: 0, y: 0 }
  const { center, rest } = windows(work)
  const zoom = center.w < work.w || center.h < work.h
  const passes: Pass[] = []
  async function add(t: Region, v: View) {
    const boxes = await detect(data, t, work, im, v)
    passes.push({ boxes, view: v, scale: Math.max(t.w, t.h) })
    return boxes
  }
  status('正在寻找小猫头…')
  const base = await add(full, upright)
  const first = mergeViews(passes)
  // A group picture should always get a complete upright grid scan.
  const group = base.filter((b) => b.score >= 0.3).length > 1
  if (!fine && !group && first.length) return first
  if (zoom) {
    status('正在精细查找 1/2 · 放大局部')
    await add(center, upright)
    status('正在精细查找 2/2 · 镜像复查')
    await add(center, { angle: 0, mirror: true })
    const central = mergeViews(passes)
    if (!fine && !group && central.length === 1) return central
  }
  status('正在精细查找 · 提亮阴影')
  await add(full, { angle: 0, mirror: true, shadows: true })
  async function grid(view: View, label: string) {
    for (const [i, t] of rest.entries()) {
      status('正在精细查找 ' + (i + 1) + '/' + rest.length + ' · ' + label)
      await add(t, view)
    }
  }
  await grid(upright, '分区扫描')
  let hits = mergeViews(passes)
  if (!fine && hits.length) return hits
  if (fine) await grid({ angle: 0, mirror: true, shadows: true }, '分区提亮')
  const angles = [90, -90, 180, 25, -25]
  for (const [i, angle] of angles.entries()) {
    status('正在精细查找 ' + (i + 1) + '/' + angles.length + ' · 旋转 ' + angle + '°')
    const wide = await add(full, { angle })
    const local = zoom ? await add(center, { angle, mirror: true }) : []
    // Check a proposed quarter-turn in both directions at the same location.
    if (angle % 90 === 0) {
      if (local.some((b) => b.score >= 0.48)) await add(center, { angle })
      if (wide.some((b) => b.score >= 0.48)) await add(full, { angle, mirror: true })
    }
    hits = mergeViews(passes)
    if (!fine && hits.length) return hits
  }
  if (fine) for (const angle of [90, -90, 180]) await grid({ angle }, '分区旋转 ' + angle + '°')
  return mergeViews(passes)
}
