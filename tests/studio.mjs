import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { dir, cache } from './fixtures.mjs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1366, height: 868 },
  })
  page.setDefaultTimeout(75000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url().slice(0, 80))
  })
  await page.goto(pathToFileURL('../../output/NekoCut/哈基软软 NekoCut.html').href)
  async function shot(name, width, height) {
    await page.setViewportSize({ width, height })
    if (name.startsWith('home-')) assert.equal(await page.locator('.rank-medal:visible').count(), 0)
    await page.screenshot({ path: dir + '/' + name + '.png', fullPage: true })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
  }
  await shot('home-1366', 1366, 868)
  await shot('home-390', 390, 844)
  await shot('home-320', 320, 680)
  await page.locator('input[type=file]').setInputFiles(process.argv[2] || cache + '/v2/orange.jpg')
  await page.locator('article a[download]').first().waitFor()
  await shot('score-320', 320, 680)
  await shot('score-390', 390, 844)
  await shot('score-1366', 1366, 920)
  console.log(await page.locator('article').first().innerText())
  const orig = await page.locator('.title-name').first().innerText()
  assert.match(orig, /^(SSS|SS|S|A) 级/)
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.getByText('保存评分卡', { exact: true }).first().click(),
  ])
  await d.saveAs(dir + '/score-download.png')
  const m = await sharp(dir + '/score-download.png').metadata()
  assert.deepEqual([m.width, m.height], [960, 1280])
  await page.getByText('更小 · ≤64 px').click()
  await page.locator('a[download*="64x64"]').first().waitFor()
  assert.equal(await page.locator('.title-name').first().innerText(), orig)
  await page.locator('[type=file]').setInputFiles(dir + '/montage.jpg')
  await page.getByText('找到了 6 个小猫头').waitFor()
  await shot('score-multi', 1280, 900)
  console.log(await page.locator('article .title-name,article .meta p').allInnerTexts())
  assert.equal(await page.locator('article .metrics').count(), 6)
  assert.equal(await page.locator('article .rank-medal:visible').count(), 6)
  const values = await page.locator('article .metrics dd,article .metrics strong').allInnerTexts()
  assert.equal(values.length, 30)
  assert.ok(values.every((v) => Number(v) >= 85 && Number(v) <= 100))
  await page.getByRole('button', { name: '返回首页' }).click()
  await page.locator('.photo-cover').waitFor()
  assert.equal(await page.locator('.rank-medal:visible').count(), 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
