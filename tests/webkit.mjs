import { webkit } from '../../../缓存/node_modules/playwright-core/index.mjs'
import { serve } from '../scripts/serve.mjs'
import { resolve } from 'node:path'
import { dir } from './fixtures.mjs'
import assert from 'node:assert/strict'
const { app, url } = await serve('../../output/NekoCut')
const browser = await webkit.launch({
  executablePath: resolve('../../缓存/WebKit离屏-2215/Playwright.exe'),
  headless: true,
})
try {
  console.log('WebKit ' + browser.version())
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    deviceScaleFactor: 2,
  })
  page.setDefaultTimeout(75000)
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(url + 'web/')
  await page.screenshot({ path: dir + '/webkit-home.png' })
  await page.locator('[type=file]').setInputFiles(dir + '/pair.png')
  await page.locator('.thumb img').first().waitFor()
  await page.screenshot({ path: dir + '/webkit-pair.png', fullPage: true })
  console.log(await page.locator('body').innerText())
  await page.getByText('调整裁剪', { exact: true }).first().tap()
  await page.getByLabel('裁剪边长').fill('48')
  await page.getByText('确认', { exact: true }).tap()
  await page.locator('a[download*="48x48"]').waitFor()
  assert.equal(
    await page
      .locator('article img')
      .first()
      .evaluate((el) => el.naturalWidth),
    48,
  )
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('Touch edit, PNG 48, no overflow')
} finally {
  await browser.close()
  app.close()
}
