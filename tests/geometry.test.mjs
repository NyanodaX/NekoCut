import test from 'node:test'
import assert from 'node:assert/strict'
import {
  side,
  square,
  tiles,
  decode,
  contain,
  original,
  nms,
  letterbox,
  workSize,
} from '../src/geometry.ts'
import { manifest, spec } from '../src/contract.ts'
import { inspect, filename } from '../src/images.ts'
test('PNG caps and deterministic filenames', () => {
  for (const [s, r128, r64] of [
    [298, 128, 64],
    [90, 90, 64],
    [48, 48, 48],
    [1.99, 1, 1],
  ]) {
    assert.equal(side(s, 128), r128)
    assert.equal(side(s, 64), r64)
    assert.equal(filename(2, r64), 'nekocut-cat-02-' + r64 + 'x' + r64 + '.png')
  }
  for (const n of [Infinity, 0, NaN, -1]) assert.throws(() => side(n, 128))
})
test('work image, square containment on sides and corners, oversized axes', () => {
  assert.deepEqual(workSize({ w: 4000, h: 3001 }), { w: 1920, h: 1440 })
  for (const x of [0, 1.3, 55, 90])
    for (const y of [0, 0.4, 32, 60]) {
      const b = { x1: x, y1: y, x2: x + 10, y2: y + 10, score: 1 }
      const p = square({ w: 100, h: 70 }, b, 0.12)
      assert.ok(
        p.x <= x &&
          p.y <= y &&
          p.x + p.s >= x + 10 &&
          p.y + p.s >= y + 10 &&
          p.x + p.s <= 100 &&
          p.y + p.s <= 70,
      )
    }
  assert.deepEqual(square({ w: 200, h: 40 }, { x1: 20, x2: 180, y1: 1, y2: 39, score: 1 }, 0), {
    x: 20,
    y: -60,
    s: 160,
  })
  assert.deepEqual(contain({ w: 1920, h: 1080 }, { w: 640, h: 640 }), { x: 0, y: 140, w: 640, h: 360 })
})
test('bounded tile coverage including last pixel', () => {
  for (const w of [1, 960, 961, 1547, 1728, 1919, 1920]) {
    const list = tiles({ w, h: 1920 })
    assert.ok(list.length <= 9)
    assert.deepEqual(list.at(-1), { w: Math.min(960, w), h: 960, x: Math.max(0, w - 960), y: 960 })
    assert.equal(new Set(list.map((t) => t.x + ',' + t.y)).size, list.length)
    for (let x = 0; x < w; x++) assert.ok(list.some((t) => t.x <= x && t.x + t.w > x))
  }
})
test('channel-major ONNX decode in odd letterbox with per-axis scaling and tile offset', () => {
  const t = { w: 960, h: 525, x: 768, y: 0 },
    im = { w: 3840, h: 1050 },
    work = { w: 1920, h: 525 }
  const data = new Float32Array(5 * 8400)
  const { left, top, sx, sy } = letterbox(t)
  for (const [i, v] of [left + 300 * sx, top + 150 * sy, 90 * sx, 120 * sy, 0.5].entries())
    data[i * 8400 + 300] = v
  data[301] = Infinity
  data[4 * 8400 + 301] = 0.9
  const boxes = decode(data, t, work, im)
  assert.equal(boxes.length, 1)
  const [b] = boxes
  assert.equal(b.x1, 2046)
  assert.equal(b.x2, 2226)
  assert.equal(b.y1, 180)
  assert.equal(b.y2, 420)
  assert.equal(original({ ...b, x1: NaN }, t, work, im), null)
  assert.deepEqual(nms([...boxes, { ...b, score: 0.4 }]), boxes)
  assert.throws(() => decode(new Float32Array(1), t, work, im))
})
test('contract rejects logits, dynamic shapes, extra channels, unsafe path', () => {
  const v = {
    ...spec,
    opset: 17,
    file: 'cat.bin',
    version: 'test',
    input: 'images',
    output: 'output0',
    source: 'fixture',
    license: 'fixture',
    exporter: 'test',
    sha256: '0'.repeat(64),
  }
  assert.deepEqual(manifest(v), v)
  for (const change of [
    { nms: true },
    { outputShape: [1, 8400, 5] },
    { dtype: 'float16' },
    { inputShape: [1, 3, -1, -1] },
    { scores: 'logits' },
    { classes: ['cat'] },
    { file: '../a.bin' },
  ])
    assert.throws(() => manifest({ ...v, ...change }))
})
test('animated WebP, GIF, APNG, broken images rejected', () => {
  const enc = new TextEncoder()
  for (const s of ['RIFF....WEBPANIM\\0000', 'GIF89a......', 'x'])
    assert.throws(() => inspect(enc.encode(s).buffer))
  const b = new Uint8Array(60),
    v = new DataView(b.buffer)
  v.setUint32(0, 0x89504e47)
  v.setUint32(4, 0x0d0a1a0a)
  v.setUint32(8, 13)
  b.set(enc.encode('IHDR'), 12)
  v.setUint32(16, 20)
  v.setUint32(20, 20)
  b.set(enc.encode('acTL'), 37)
  assert.throws(() => inspect(b.buffer), /暂不支持/)
})
