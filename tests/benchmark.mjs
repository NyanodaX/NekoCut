import { frontal } from '../src/frontal.ts'
import { tiles, workSize, nms, original } from '../src/geometry.ts'
import sharp from 'sharp'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
const folder = resolve(process.env.NEKO_SAMPLES || '../../缓存/NekoCut/samples')
const model = JSON.parse(readFileSync('public/models/frontal.json'))
const fm = (b) => [Math.round(b.x1), Math.round(b.y1), Math.round(b.x2), Math.round(b.y2), b.score]
for (const file of readdirSync(folder).filter((f) => /\.(jpg|webp|png)$/i.test(f))) {
  const input = sharp(resolve(folder, file)),
    { width: w, height: h } = await input.metadata(),
    im = { w, h }
  const work = workSize(im)
  const data = await input.resize(work.w, work.h, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
  const start = Date.now()
  const run = (t, f) =>
    frontal(model, data, work, t, f)
      .map((b) => original(b, t, work, im))
      .filter(Boolean)
  const boxes = run({ ...work, x: 0, y: 0 }, false)
  const normal = Date.now() - start
  const more = nms([...boxes, ...tiles(work).flatMap((t) => run(t, true))])
  console.log(file, w, h, normal, boxes.map(fm), Date.now() - start, more.map(fm))
}
