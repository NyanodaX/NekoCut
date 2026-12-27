import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rank, coat, assess, profile } from '../src/profile.ts'
import sharp from 'sharp'
test('grade thresholds use the rounded score', () => {
  assert.deepEqual([85, 89, 90, 93, 94, 96, 97, 100].map(rank), [
    'A',
    'A',
    'S',
    'S',
    'SS',
    'SS',
    'SSS',
    'SSS',
  ])
})
test('coat labels keep a neutral fallback', () => {
  assert.equal(coat(0.9, 0, 0, 0.5, 0.6, 0.2), '橘')
  assert.equal(coat(0.04, 0.79, 0.02, 0.1, 0.88, 0.2), '白')
  assert.equal(coat(0.05, 0.03, 0.21, 0.3, 0.52, 0.3), '狸')
  assert.equal(coat(0.19, 0.32, 0.26, 0.3, 0.52, 0.3), '三花')
  assert.equal(coat(0.04, 0.21, 0.14, 0.25, 0.55, 0.1), '猫猫')
})
test('the title and grade are deterministic, derived from the same four scores', () => {
  const rgb = new Float32Array(224 * 224 * 3).fill(0.4)
  rgb.fill(0.62, 0, 224 * 224)
  rgb.fill(0.12, 224 * 224 * 2)
  for (const ratio of [1, 1.22, 0.7]) {
    const p = assess(rgb, ratio, 128)
    assert.deepEqual(assess(rgb, ratio, 128), p)
    assert.match(p.title, /^(绒蓬蓬|毛茸茸|软乎乎|糯叽叽|暖融融)橘(团子|面包|毛球|布丁)$/)
    assert.equal(p.values.length, 4)
    assert.ok(p.values.every((x) => x >= 85 && x <= 100))
    assert.equal(p.score, Math.round(p.values.reduce((s, x) => s + x, 0) / 4))
    assert.equal(p.grade, rank(p.score))
  }
})
test('different flip guesses or low confidence suppress a breed guess', async () => {
  const px = { width: 224, height: 224, data: new Uint8ClampedArray(224 * 224 * 4).fill(128) }
  const one = async (a, b) => {
    let i = 0
    return (
      await profile(px, { w: 224, h: 224 }, { x1: 8, y1: 10, x2: 190, y2: 180 }, async () => [a, b][i++])
    ).breed
  }
  const scores = (index) => Float32Array.from({ length: 12 }, (_, i) => (i === index ? 10 : 0))
  assert.equal(await one(scores(4), scores(3)), undefined)
  assert.equal(await one(scores(-1), scores(-1)), undefined)
  assert.equal(await one(scores(4), scores(4)), '英国短毛猫')
})
test('badge atlas contains four independent transparent frames', async () => {
  const frames = new Set()
  for (let i = 0; i < 4; i++) {
    const data = await sharp('public/ranks.png')
      .extract({ left: i * 400, top: 0, width: 400, height: 170 })
      .raw()
      .toBuffer()
    const alpha = data.filter((_, j) => j % 4 === 3)
    assert.ok(alpha.includes(0) && alpha.includes(255))
    assert.equal(alpha.filter((a, j) => a > 0 && (j % 400 === 0 || j % 400 === 399)).length, 0)
    frames.add(data.toString('base64'))
  }
  assert.equal(frames.size, 4)
})
