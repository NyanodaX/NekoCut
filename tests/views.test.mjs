import assert from 'node:assert/strict'
import test from 'node:test'
import { windows, search } from '../src/search.ts'
import { preprocess, decodeView, mergeViews, related } from '../src/views.ts'
const size = { w: 640, h: 640 },
  full = { x: 0, y: 0, ...size }
const box = { x1: 390, x2: 450, y1: 180, y2: 280, score: 0.62 }
const tensor = (x, y, w, h) => {
  const a = new Float32Array(42000)
  for (const [j, v] of [x, y, w, h, 0.8].entries()) a[8400 * j + 25] = v
  return a
}
test('inverse projections for rotation, mirror and offsets', () => {
  for (const [angle, mirror, x, y, w, h] of [
    [0, false, 420, 230, 60, 100],
    [0, true, 220, 230, 60, 100],
    [90, false, 410, 420, 100, 60],
    [-90, false, 230, 220, 100, 60],
    [180, false, 220, 410, 60, 100],
    [90, true, 230, 420, 100, 60],
  ]) {
    const [p] = decodeView(tensor(x, y, w, h), full, size, size, { angle, mirror })
    assert.deepEqual({ ...p, score: box.score }, box)
  }
  const tile = { ...full, x: 80 }
  assert.equal(
    decodeView(tensor(20, 320, 40, 60), tile, { ...size, w: 720 }, size, { angle: 0 }).length,
    0,
  )
  assert.equal(decodeView(tensor(20, 320, 40, 60), full, size, size, { angle: 0 }).length, 1)
})
test('edge rotation and mirror sample RGB in the expected orientation', () => {
  const px = new Uint8ClampedArray(640 * 640 * 4)
  px.set([255, 128, 0, 255], 4 * (30 * 640 + 56))
  const image = { width: 640, height: 640, data: px }
  const rgb = preprocess(image, full, { angle: 90, mirror: true })
  const off = 56 * 640 + 30
  assert.equal(rgb[off], 1)
  assert.ok(Math.abs(rgb[off + 640 * 640] - 128 / 255) < 1e-6)
  assert.equal(rgb[off + 2 * 640 * 640], 0)
})
test('overlapping tiles need different orientations or scales for corroboration', () => {
  const q = { view: { angle: 0 }, scale: 960, boxes: [box] }
  const blank = { ...q, boxes: [] }
  assert.deepEqual(mergeViews([blank, q, q]), [])
  assert.deepEqual(mergeViews([blank, q, { ...q, view: { angle: 0, mirror: true } }]), [box])
  assert.deepEqual(mergeViews([blank, q, { ...q, scale: 740 }]), [box])
  assert.ok(related(box, { ...box, x1: 400, x2: 425 }))
})
test('adaptive grid covers every border and has no duplicates', () => {
  for (const w of [1, 319, 320, 641, 1280, 1920])
    for (const h of [1, 321, 540, 1080, 1920]) {
      const { center, rest } = windows({ w, h })
      const all = [center, ...rest]
      assert.ok(all.length <= 9)
      assert.equal(new Set(all.map((t) => [t.x, t.y].join(':'))).size, all.length)
      for (const axis of ['x', 'y']) {
        const k = axis === 'x' ? 'w' : 'h',
          maximum = axis === 'x' ? w : h
        for (let i = 0; i < maximum; i++) assert.ok(all.some((t) => t[axis] <= i && i < t[axis] + t[k]))
      }
    }
})
test('bounded search includes all angles and short-circuits strong full views', async () => {
  const views = []
  const detect = async (_d, t, _w, _im, v) => {
    views.push(v.angle)
    return []
  }
  const im = { width: 1920, height: 1920 }
  await search(detect, im, size, true, () => {})
  assert.deepEqual(
    [...new Set(views)].sort((a, b) => a - b),
    [-90, -25, 0, 25, 90, 180],
  )
  assert.ok(views.length <= 60)
  let n = 0
  await search(
    async () => {
      n++
      return [box]
    },
    im,
    size,
    false,
    () => {},
  )
  assert.equal(n, 1)
})
