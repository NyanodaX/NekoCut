import { chromium } from 'playwright-core'
import { serve } from '../scripts/serve.mjs'
import { resolve } from 'node:path'
const cache = resolve('../../缓存/NekoCut')
const { app, url } = await serve('../../output/NekoCut')
const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--disable-background-networking', '--disable-gpu', '--no-first-run'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 868 } })
  page.on('console', (msg) => console.log(msg.text()))
  page.on('pageerror', console.error)
  await page.goto(url + 'web/')
  for (const [w, h] of [
    [1366, 868],
    [390, 844],
    [320, 680],
  ]) {
    await page.setViewportSize({ width: w, height: h })
    await page.screenshot({ path: cache + '/' + w + '.png', fullPage: true })
  }
  await page.setViewportSize({ width: 1200, height: 900 })
  await page.locator('[type=file]').setInputFiles(cache + '/samples/Cat03.jpg')
  await page.waitForTimeout(2500)
  console.log(await page.locator('body').innerText())
  await page.screenshot({ path: cache + '/found.png', fullPage: true })
} finally {
  await browser.close()
  app.close()
}
