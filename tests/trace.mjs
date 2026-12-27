import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { writeFile, readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { cache, dir } from './fixtures.mjs'
const server = await createServer({ server: { host: '127.0.0.1', port: 5673, hmr: false } })
await server.listen()
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(() => {
    document.body.replaceChildren(document.createElement('input'))
    document.querySelector('input').type = 'file'
  })
  await page.exposeFunction('emit', (label, b64) =>
    writeFile(cache + '/v2/' + label + '.f32', Buffer.from(b64, 'base64')),
  )
  page.on('console', (m) => console.log(m.text().slice(0, 500)))
  const file = await readFile(process.argv[2] || dir + '/pair.png')
  const cases = process.argv.includes('--more')
    ? [
        ['dog', await readFile(cache + '/samples/dog.jpg')],
        ['tiny', await readFile(dir + '/tiny.jpg')],
        [90, file],
      ]
    : process.argv.includes('--diagnose')
      ? [
          [-25, file],
          ['montage', await readFile(dir + '/montage.jpg')],
          [25, file],
          ['dark', file],
        ]
      : []
  for (const [name, src] of [['source', file], ...cases]) {
    const buffer =
      typeof name === 'number'
        ? await sharp(src).rotate(name, { background: '#727272' }).jpeg({ quality: 96 }).toBuffer()
        : name === 'dark'
          ? await sharp(src).modulate({ brightness: 0.5 }).jpeg({ quality: 96 }).toBuffer()
          : src
    await page.locator('input').setInputFiles({ name: name + '.jpg', mimeType: 'image/jpeg', buffer })
    await page.evaluate(
      async ({ name, all }) => {
        const { loadYolo } = await import('/src/yolo.ts')
        const { workPixels, loadPhoto } = await import('/src/images.ts')
        const { search, windows } = await import('/src/search.ts')
        const p = await loadPhoto(document.querySelector('input').files[0], 0)
        const data = workPixels(p),
          work = { w: data.width, h: data.height }
        function encode(a) {
          let s = ''
          const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
          for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768))
          return btoa(s)
        }
        let trace
        const model = (window.detector ??= await loadYolo(location.href, undefined, (x, y) => {
          if (!trace) trace = [window.emit('input', encode(x)), window.emit('web', encode(y))]
        }))
        const compact = (xs) =>
          xs.map((b) => [
            b.score.toFixed(3),
            ...[
              (b.x1 + b.x2) / 2 / p.w,
              (b.y1 + b.y2) / 2 / p.h,
              (b.x2 - b.x1) / p.w,
              (b.y2 - b.y1) / p.h,
            ].map((x) => +(x * 100).toFixed(1)),
          ])
        const run = async (d, t, w, im, v) => {
          const boxes = await model(d, t, w, im, v)
          if (boxes.length)
            console.log(
              JSON.stringify([
                name,
                t.x,
                t.y,
                t.w,
                v.angle,
                v.mirror ? 'M' : '',
                v.shadows ? 'S' : '',
                compact(boxes),
              ]),
            )
          return boxes
        }
        if (name === 'source') {
          await run(data, windows(work).center, work, p, { angle: 0, mirror: true })
          await Promise.all(trace)
        }
        if (all) {
          const hits = await search(run, data, p, true, () => {})
          console.log('RESULT ' + name + ' ' + JSON.stringify(compact(hits)))
          for (const b of hits) {
            const k = work.w / p.w,
              cx = ((b.x1 + b.x2) * k) / 2,
              cy = ((b.y1 + b.y2) * k) / 2,
              s = Math.max(b.x2 - b.x1, b.y2 - b.y1) * k
            for (const factor of [2.5, 3.5]) {
              const w = Math.min(work.w, Math.round(s * factor)),
                h = Math.min(work.h, Math.round(s * factor))
              const t = {
                w,
                h,
                x: Math.min(work.w - w, Math.max(0, Math.round(cx - w / 2))),
                y: Math.min(work.h - h, Math.max(0, Math.round(cy - h / 2))),
              }
              await run(data, t, work, p, { angle: 0 })
            }
          }
        }
        URL.revokeObjectURL(p.url)
      },
      { name, all: cases.length > 0 },
    )
  }
} finally {
  await browser.close()
  await server.close()
}
