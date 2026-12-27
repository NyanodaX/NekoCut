import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { serve } from '../scripts/serve.mjs'
import { fixtures, dir, samples } from './fixtures.mjs'
import { writeFile } from 'node:fs/promises'
await fixtures()
const { app, url } = await serve('../../output/NekoCut')
const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--disable-background-networking', '--disable-gpu'],
})
const stats = []
try {
  const page = await browser.newPage({ viewport: { width: 1220, height: 940 } })
  page.setDefaultTimeout(35000)
  await page.goto(url + 'web/')
  for (const name of [
    'wide.jpg',
    'oriented.jpg',
    'pair.png',
    'tiny.jpg',
    'montage.jpg',
    'Cat03.jpg',
    'Cat_August_2010-4.jpg',
    'Cat_November_2010-1a.jpg',
    'chelsea.png',
    'dog.jpg',
    'Teddy_bear.jpg',
  ]) {
    const folder = /^(Cat|chelsea|dog|Teddy)/.test(name) ? samples : dir
    await page.evaluate(() => {
      window.slices = []
      window.events?.disconnect()
      window.events = new MutationObserver(() => {
        const s = document.querySelector('.status')?.textContent
        if (s?.includes('精细查找 ') && !window.slices.includes(s)) window.slices.push(s)
      })
      window.events.observe(document.querySelector('main'), {
        subtree: true,
        childList: true,
        characterData: true,
      })
    })
    const start = Date.now()
    await page.locator('input[type=file]').setInputFiles(folder + '/' + name)
    await page.locator('.original').waitFor()
    await page
      .locator('.status .feedback')
      .filter({ hasText: /正在|首次/ })
      .waitFor({ state: 'detached' })
    await page.waitForFunction(
      () =>
        document.querySelectorAll('article').length === document.querySelectorAll('.thumb img').length,
    )
    const state = async () =>
      page.evaluate(() => ({
        status: document.querySelector('.status').textContent,
        boxes: [...document.querySelectorAll('.outline')].map((e) =>
          [e.style.left, e.style.top, e.style.width, e.style.height].map(
            (x) => +parseFloat(x).toFixed(1),
          ),
        ),
      }))
    const first = await state()
    const ms = Date.now() - start
    first.slices = await page.evaluate(() => window.slices)
    await page.screenshot({ path: dir + '/' + name + '-a.png', fullPage: true })
    let fine
    if (!first.status && /^(pair|tiny|montage|Cat_August)/.test(name)) {
      await page.getByText('精细查找', { exact: true }).click()
      await page
        .locator('.status .feedback')
        .filter({ hasText: /正在|首次/ })
        .waitFor({ state: 'detached' })
      await page.waitForTimeout(120)
      fine = await state()
      await page.screenshot({ path: dir + '/' + name + '-b.png', fullPage: true })
    }
    stats.push({ name, first, ms, fine })
    console.log(JSON.stringify(stats.at(-1)))
  }
  await writeFile(dir + '/detection.json', JSON.stringify(stats, null, 2))
  for (const { name, first, fine } of stats) {
    const expected = { 'pair.png': 2, 'montage.jpg': 6, 'dog.jpg': 0, 'Teddy_bear.jpg': 0 }[name] ?? 1
    assert.equal(first.boxes.length, expected, name)
    if (fine) assert.equal(fine.boxes.length, expected, name + ' fine')
  }
} finally {
  await browser.close()
  app.close()
}
