import assert from 'node:assert/strict'
import test from 'node:test'
import { animals, onDog, review } from '../src/review.ts'
const head = { x1: 120, x2: 160, y1: 130, y2: 190, score: 0.85 }
const body = { x1: 20, x2: 215, y1: 80, y2: 252, score: 0.9 }
test('context channels and inverse padding match original dimensions', () => {
  const output = new Float32Array(2100 * 6)
  for (const [j, v] of [160, 160, 120, 100, 0.77, 0.05].entries()) output[2100 * j] = v
  const size = { w: 640, h: 320 }
  const a = animals(output, { ...size, x: 0, y: 0 }, size)
  assert.equal(a.dogs.length, 0)
  assert.deepEqual({ ...a.cats[0], score: 0 }, { x1: 200, y1: 60, x2: 440, y2: 260, score: 0 })
})
test('a dog elsewhere cannot suppress an unrelated head', () => {
  const dog = { ...body, x1: 220, x2: 310 }
  assert.equal(onDog(head, { cats: [], dogs: [dog] }), false)
  assert.equal(onDog(head, { cats: [body], dogs: [body] }), false)
  assert.equal(onDog(head, { cats: [], dogs: [body] }), false)
  assert.equal(onDog({ ...head, score: 0.6 }, { cats: [], dogs: [body] }), true)
})
test('a body box alone never supplies the final head position', async () => {
  const check = async () => []
  const hits = await review(
    check,
    { width: 640, height: 640 },
    { w: 640, h: 640 },
    [],
    { cats: [body], dogs: [] },
    () => {},
  )
  assert.deepEqual(hits, [])
})
