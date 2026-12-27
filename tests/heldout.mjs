// Score the actual production worker at its automatic-search settings.
// One photo per task, exactly the same browser decode/scale as the UI.
import { chromium } from 'playwright-core'
import { readFile, writeFile } from 'node:fs/promises'
import { serve } from '../scripts/serve.mjs'
import { cache, dir } from './fixtures.mjs'
import { iou } from '../src/geometry.ts'
import assert from 'node:assert/strict'
const { app, url } = await serve('../../output/NekoCut')
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const base = cache + '/pets/'
  const { samples } = JSON.parse(await readFile(base + 'split.json'))
  const items = samples.filter((r) => r[2] === 'test')
  const jobs = items.slice()
  const results = []
  const handle = async () => {
    const page = await browser.newPage({ viewport: { width: 780, height: 780 } })
    page.setDefaultTimeout(120000)
    await page.goto(url + 'web/')
    while (jobs.length) {
      const [name, , , n] = jobs.pop()
      const text = await readFile(base + 'labels/test/' + name + '.txt', 'utf8')
      const gt = text
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [, x, y, w, h] = line.split(' ').map(Number)
          return { x1: x - w / 2, y1: y - h / 2, x2: x + w / 2, y2: y + h / 2 }
        })
      assert.equal(gt.length, n)
      await page.locator('input[type=file]').setInputFiles(base + 'images/test/' + name + '.jpg')
      await page.waitForFunction(
        () => {
          const src = document.querySelector('.original img')?.src
          if (!src || src === window.lastPic || document.querySelector('.status .spin')) return false
          if (!document.querySelector('article,.status .feedback')) return false
          window.lastPic = src
          return true
        },
        undefined,
        { polling: 80 },
      )
      assert.equal(await page.locator('.error').count(), 0)
      const boxes = await page.locator('.outline').evaluateAll((es) =>
        es.map((e) => {
          const [x1, y1, w, h] = [e.style.left, e.style.top, e.style.width, e.style.height].map(
            (v) => parseFloat(v) / 100,
          )
          return { x1, y1, x2: x1 + w, y2: y1 + h }
        }),
      )
      const pool = gt.slice()
      let tp = 0
      for (const b of boxes) {
        const match = pool.map((g) => iou(b, g)),
          best = Math.max(0, ...match)
        if (best >= 0.5) {
          pool.splice(match.indexOf(best), 1)
          tp++
        }
      }
      results.push({ name, n, boxes, tp, fp: boxes.length - tp, fn: n - tp })
      if (results.length % 20 === 0) console.log(results.length, items.length)
    }
    await page.close()
  }
  await Promise.all(Array.from({ length: 5 }, handle))
  const sum = (k) => results.reduce((s, r) => s + r[k], 0)
  const tp = sum('tp'),
    fp = sum('fp'),
    fn = sum('fn')
  const metrics = {
    photos: results.length,
    truth: sum('n'),
    tp,
    fp,
    fn,
    dogPhotos: results.filter((r) => !r.n).length,
    dogsWithBoxes: results.filter((r) => !r.n && r.fp).length,
    precision: tp / (tp + fp),
    recall: tp / (tp + fn),
  }
  console.log(metrics)
  await writeFile(dir + '/heldout.json', JSON.stringify({ metrics, results }, null, 2))
} finally {
  await browser.close()
  app.close()
}
