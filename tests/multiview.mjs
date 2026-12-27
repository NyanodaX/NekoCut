// Supply a local photo for this test. No photo or crop goes into either distributable.
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import sharp from 'sharp'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const input = resolve(process.argv[2])
const qa = resolve('../../缓存/NekoCut/qa/angles')
await mkdir(qa, { recursive: true })
const app = pathToFileURL('../../output/NekoCut/哈基软软 NekoCut.html').href
const browser = await chromium.launch({ channel: 'msedge', args: ['--disable-background-networking'] })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1300, height: 1000 },
  })
  page.setDefaultTimeout(45000)
  const requests = [],
    stats = []
  page.context().on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  page.on('pageerror', (e) => console.error(e.message.slice(0, 200)))
  await page.goto(app)
  const file = await readFile(input)
  const cases = new Map([
    ['source', file],
    ['mirror', sharp(file).flop()],
    ...[90, 180, 270, 25, -25].map((d) => ['turn' + d, sharp(file).rotate(d, { background: '#727272' })]),
    ['dark', sharp(file).modulate({ brightness: 0.5 })],
    ['small', sharp(file).resize(960)],
  ])
  async function state() {
    await page.locator('.original').waitFor()
    await page
      .locator('.status .feedback')
      .filter({ hasText: /正在|首次/ })
      .waitFor({ state: 'detached' })
    await page.waitForFunction(
      () =>
        document.querySelectorAll('article').length ===
        document.querySelectorAll('article a[download]').length,
    )
    return page.evaluate(() => ({
      boxes: [...document.querySelectorAll('.outline')].map((e) =>
        [e.style.left, e.style.top, e.style.width, e.style.height].map((x) => +parseFloat(x).toFixed(2)),
      ),
      status: document.querySelector('.status').textContent,
    }))
  }
  async function save(name) {
    const [d] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('article a[download]').first().click(),
    ])
    await d.saveAs(qa + '/' + name + '.png')
  }
  for (const [name, s] of cases) {
    const buffer = Buffer.isBuffer(s) ? s : await s.jpeg({ quality: 96 }).toBuffer()
    const start = Date.now()
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: name + '.jpg', mimeType: 'image/jpeg', buffer })
    const first = await state()
    const result = { name, first, ms: Date.now() - start }
    if (first.boxes.length) await save(name)
    if (name === 'source') {
      await page.screenshot({ path: qa + '/app.png', fullPage: true })
      if (first.boxes.length) {
        await page.getByText('更小 · ≤64 px').click()
        await page.locator('a[download*="64x64"]').first().waitFor()
        await save('source-64')
        await page.getByText('小图 · ≤128 px').click()
      }
    }
    if (!first.boxes.length || name === 'source') {
      await page.getByText('精细查找', { exact: true }).click()
      result.fine = await state()
      if (result.fine.boxes.length) await save(name + '-fine')
    }
    console.log(JSON.stringify(result))
    stats.push(result)
  }
  await writeFile(qa + '/report.json', JSON.stringify({ stats, requests }, null, 2))
  assert.equal(requests.length, 0)
  assert.equal(stats[0].first.boxes.length, 1)
  assert.equal(stats[0].fine.boxes.length, 1)
  // Compare every transformed detection with the baseline location, without
  // assuming anything about the input photo's content or position.
  const [x, y, w, h] = stats[0].first.boxes[0]
  const { width, height } = await sharp(file).metadata()
  const dx = ((x + w / 2 - 50) * width) / 100,
    dy = ((y + h / 2 - 50) * height) / 100
  for (const { name, first } of stats) {
    assert.equal(first.boxes.length, 1, name)
    const [l, t, a, b] = first.boxes[0]
    const angle = name.startsWith('turn') ? (Number(name.slice(4)) * Math.PI) / 180 : 0
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const tw = width * Math.abs(c) + height * Math.abs(s),
      th = height * Math.abs(c) + width * Math.abs(s)
    const ex = 50 + (100 * (name === 'mirror' ? -dx : dx * c - dy * s)) / tw,
      ey = 50 + (100 * (dx * s + dy * c)) / th
    assert(
      Math.abs(l + a / 2 - ex) < 0.25 * a && Math.abs(t + b / 2 - ey) < 0.25 * b,
      name + ' location drift',
    )
  }
} finally {
  await browser.close()
}
