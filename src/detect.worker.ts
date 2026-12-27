import { frontal, type Cascade } from './frontal.ts'
import { nms, original, tiles, type Box, type Size } from './geometry.ts'
import { absent, fetchAsset, incompatible, loadError } from './contract.ts'
import { loadYolo } from './yolo.ts'
import { profile, type Profile } from './profile.ts'
import { review } from './review.ts'
import { search } from './search.ts'
import type { Embedded } from './portable.ts'
type Job = { id: number; pixels: ImageData; im: Size; base: string; fine: boolean; pack?: Embedded }
let detect: Awaited<ReturnType<typeof loadYolo>> | undefined
let cascade: Cascade | undefined

async function legacy({ base, pixels, im, fine }: Job, status: (s: string) => void) {
  const model: Cascade =
    cascade ?? (await (await fetchAsset(base, 'models/frontal.json')).json().catch(() => null))
  if (
    !Array.isArray(model) ||
    model.length !== 20 ||
    !model.every((stage) => Array.isArray(stage[1]) && stage[1].length > 0 && Number.isFinite(stage[0]))
  )
    throw Error(incompatible)
  cascade = model
  const w = { w: pixels.width, h: pixels.height }
  const run = (t: typeof w & { x: number; y: number }, deep: boolean) =>
    frontal(model, pixels.data, w, t, deep)
      .map((b) => original(b, t, w, im))
      .filter((b): b is Box => !!b)
  const boxes = run({ x: 0, y: 0, ...w }, false)
  if (fine || !boxes.length) {
    const slices = tiles(w)
    for (const [i, t] of slices.entries()) {
      status('正在精细查找 ' + (i + 1) + '/' + slices.length + '…')
      boxes.push(...run(t, true))
    }
  }
  return nms(
    boxes.filter(
      (a) =>
        !boxes.some(
          (b) =>
            b.x2 - b.x1 > (a.x2 - a.x1) * 1.45 &&
            a.x1 >= b.x1 &&
            a.x2 <= b.x2 &&
            a.y1 >= b.y1 &&
            a.y2 <= b.y2,
        ),
    ),
    21,
  )
}
const ctx = self as unknown as DedicatedWorkerGlobalScope
ctx.onmessage = async ({ data: job }: MessageEvent<Job>) => {
  const { id, pixels, im, base, fine, pack } = job
  const status = (s: string) => ctx.postMessage({ id, status: s })
  try {
    if (!detect && !cascade) status('首次使用，需要加载识别模型')
    let boxes: Box[]
    const profiles: Profile[] = []
    if (__HAS_YOLO__) {
      const run = (detect ??= await loadYolo(base, pack))
      const heads = await search(run, pixels, im, fine, status)
      status('正在数小耳朵，核对猫头位置…')
      boxes = await review(run, pixels, im, heads, await run.context(pixels, im), status)
      if (boxes.length) status('正在收集可爱证据…')
      for (const b of boxes.slice(0, 20)) profiles.push(await profile(pixels, im, b, run.classify))
    } else boxes = await legacy(job, status)
    ctx.postMessage({ id, boxes, profiles })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    ctx.postMessage({
      id,
      error: [incompatible, loadError, absent].includes(msg)
        ? msg
        : '识别过程中出了点问题，请重试或手动框选。',
    })
  }
}
