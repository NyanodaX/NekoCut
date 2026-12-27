import { chromium } from 'playwright-core'
import { dir } from './fixtures.mjs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readFile } from 'node:fs/promises'
const browser = await chromium.launch({ channel: 'msedge', args: ['--disable-background-networking'] })
try {
  const page = await browser.newPage({ offline: true, acceptDownloads: true })
  const requests = []
  page.on('pageerror', (e) => console.log(e.message.slice(0, 100)))
  page.on('request', (r) => requests.push(new URL(r.url()).protocol))
  page.setDefaultTimeout(75000)
  await page.goto(pathToFileURL('../../output/NekoCut/哈基软软 NekoCut.html').href)
  await page.locator('input[type=file]').setInputFiles(dir + '/pair.png')
  await page.getByText('找到了 2 个小猫头').waitFor()
  await page.getByText('更小 · ≤64 px').click()
  const [d] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('a[download*="64x64"]').first().click(),
  ])
  const { width, height } = await sharp(await readFile(await d.path())).metadata()
  assert.deepEqual([width, height], [64, 64])
  assert(requests.every((p) => !['http:', 'https:'].includes(p)))
  console.log('file:// offline 2 faces, download', d.suggestedFilename(), [...new Set(requests)])
} finally {
  await browser.close()
}
