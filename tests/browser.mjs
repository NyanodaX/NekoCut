import { chromium } from 'playwright-core'
import { serve } from '../scripts/serve.mjs'
import { fixtures, dir, samples } from './fixtures.mjs'
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'
await fixtures()
const { app, url } = await serve('../../output/NekoCut')
const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--disable-background-networking', '--disable-gpu'],
})
const report = [],
  network = [],
  errors = []
const done = (s) => {
  report.push(s)
  console.log(s)
}
const page = await browser.newPage({
  viewport: { width: 1366, height: 868 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
})
page.setDefaultTimeout(75000)
page.on('pageerror', (e) => errors.push(e.message))
page.context().on('request', (r) => network.push([r.url(), r.method(), r.postDataBuffer()?.length || 0]))
const upload = (f) => page.locator('[type=file]').setInputFiles(typeof f === 'string' ? dir + '/' + f : f)
const click = (name, n = 0) => page.getByRole('button', { name, exact: true }).nth(n).click()
const shot = (name) => page.screenshot({ path: dir + '/' + name + '.png', fullPage: true })
const waitText = (txt) => page.getByText(txt, { exact: false }).first().waitFor()
const out = (n = 0) => page.locator('article').nth(n)
const urlOf = () => out().locator('.thumb img').getAttribute('src')
async function noOverflow() {
  const d = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  assert(d[0] <= d[1], JSON.stringify(d))
}
async function download(size, n = 0, num = n + 1) {
  const btn = out(n).locator('a[download]')
  await btn.waitFor()
  const [file] = await Promise.all([page.waitForEvent('download'), btn.click()])
  assert.equal(
    file.suggestedFilename(),
    'nekocut-cat-' + String(num).padStart(2, '0') + '-' + size + 'x' + size + '.png',
  )
  const buf = await readFile(await file.path())
  const { width, height, format, exif } = await sharp(buf).metadata()
  assert.deepEqual([width, height, format, exif], [size, size, 'png', undefined])
  assert((await out(n).innerText()).includes('文件为 ' + size + ' × ' + size))
  return sharp(buf).removeAlpha().raw().toBuffer()
}
try {
  await page.goto(url + 'web/')
  done('Engine ' + browser.version())
  for (const [width, height] of [
    [1366, 868],
    [390, 844],
    [320, 720],
  ]) {
    await page.setViewportSize({ width, height })
    await noOverflow()
    assert.equal(await page.locator('.rank-medal:visible').count(), 0)
    assert.equal(await page.locator('.cover-title .rank-medal').count(), 0)
    await shot('home-' + width)
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await shot('zoom')
  await noOverflow()
  await page.evaluate(() => (document.documentElement.style.fontSize = ''))
  await click('使用说明')
  assert.equal(await page.locator('dialog .rank-medal:visible').count(), 4)
  const help = await page.locator('dialog').innerText()
  assert(
    help.includes('https://commons.wikimedia.org/wiki/File:Cat_August_2010-4.jpg') &&
      help.includes('https://creativecommons.org/licenses/by-sa/3.0/'),
  )
  assert(await page.locator('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth))
  await noOverflow()
  await page.keyboard.press('Escape')
  await click('音效')
  await click('音效')
  await page.setViewportSize({ width: 1280, height: 900 })
  done('Desktop, narrow layouts, 200% text, help and sound controls')
  await upload('pair.png')
  await waitText('找到了 2 个小猫头')
  await download(128)
  await download(128, 1)
  const bottom = await page.locator('.controls').boundingBox()
  assert((await out().boundingBox()).y >= bottom.y + bottom.height)
  assert.equal(await page.locator('button button,a button,button a').count(), 0)
  const first = await urlOf()
  await click('调整裁剪')
  const handle = await page.locator('.se').boundingBox()
  const initSize = Number(await page.getByLabel('裁剪边长').inputValue())
  await page.mouse.move(handle.x + 22, handle.y + 22)
  await page.mouse.down()
  await page.mouse.move(handle.x + 4, handle.y + 4, { steps: 3 })
  await page.mouse.up()
  assert(Number(await page.getByLabel('裁剪边长').inputValue()) < initSize)
  await page.locator('.stage').press('Shift+ArrowRight')
  await page.locator('.stage').press('-')
  await page.waitForTimeout(260)
  await shot('editing')
  await click('取消')
  assert.equal(await urlOf(), first)
  await page.waitForFunction(() => document.activeElement.textContent.includes('调整裁剪'))
  await click('调整裁剪')
  await page.getByLabel('裁剪边长').fill('90')
  await click('确认')
  await download(90)
  await download(128, 1)
  await click('删除小猫头 2')
  assert.equal(await page.locator('article').count(), 1)
  await click('更小 · ≤64 px')
  await download(64)
  await click('小图 · ≤128 px')
  await download(90)
  done('Multi-cat, independent PNG files, edit, keyboard, cancel, return focus, delete')
  await upload('wide.jpg')
  await waitText('找到了 1 个小猫头')
  const before = await download(128)
  await upload('oriented.jpg')
  await waitText('找到了 1 个小猫头')
  const after = await download(128)
  const diff = before.reduce((s, x, i) => s + Math.abs(x - after[i]), 0) / before.length
  assert(diff < 14, 'EXIF mean difference ' + diff)
  done('EXIF-6 vs upright 1920x1080 PNG mean pixel difference ' + diff.toFixed(2))
  await click('更多设置')
  const models = () => network.filter((n) => n[0].includes('models/')).length
  const count = models()
  await page.evaluate(() => {
    const old = HTMLCanvasElement.prototype.toBlob
    let first = true
    HTMLCanvasElement.prototype.toBlob = function (cb, ...a) {
      const delay = first ? 400 : 0
      first = false
      return old.call(this, (b) => setTimeout(() => cb(b), delay), ...a)
    }
  })
  await page.getByLabel('自动边距').fill('35')
  await click('更小 · ≤64 px')
  await page.getByLabel('自动边距').fill('5')
  await page.waitForTimeout(550)
  await download(64)
  assert.equal(models(), count)
  await click('小图 · ≤128 px')
  await click('精细查找')
  await waitText('正在精细查找')
  await click('取消查找')
  await waitText('已取消查找')
  await upload('plane.webp')
  await waitText('暂时没找到')
  assert.equal(await page.locator('article .metrics').count(), 0)
  await click('手动框选')
  await page.getByLabel('裁剪边长').fill('298')
  await click('确认')
  const padded = await download(128)
  assert.deepEqual([...padded.subarray(0, 3)], [247, 246, 243])
  const mid = (64 * 128 + 64) * 3
  assert.deepEqual([...padded.subarray(mid, mid + 3)], [18, 37, 72])
  await page.getByLabel('减少透明效果').check()
  await page.getByLabel('减少动态效果').check()
  await click('更小 · ≤64 px')
  await download(64)
  await click('小图 · ≤128 px')
  assert.deepEqual(await download(128), padded)
  await shot('solid')
  for (const s of [90, 48]) {
    await click('调整裁剪')
    await page.getByLabel('裁剪边长').fill(String(s))
    await click('确认')
    await download(s)
    await click('更小 · ≤64 px')
    await download(Math.min(64, s))
    await click('小图 · ≤128 px')
  }
  done(
    'Stale encodes, no model reload, tile cancellation, decoded PNG pixels for 298/90/48, both caps, fixed padding, reduced effects',
  )
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await click('调整裁剪')
  await noOverflow()
  await shot('editor-mobile-contrast')
  await click('取消')
  await download(48)
  await page.emulateMedia({ forcedColors: 'none' })
  await page.setViewportSize({ width: 390, height: 844 })
  await click('更多设置')
  await upload('pair.png')
  await waitText('找到了 2 个小猫头')
  await click('调整裁剪')
  await page.waitForTimeout(100)
  await shot('editor-phone')
  const box = await page.locator('.box').boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.45, { steps: 4 })
  await page.mouse.up()
  assert.notEqual((await page.locator('.box').boundingBox()).x, box.x)
  await click('确认')
  await download(128)
  await noOverflow()
  done('Mobile-size drag, forced colors, reduced motion and PNG download')
  await page.setViewportSize({ width: 1280, height: 900 })
  for (const [f, message] of [
    ['huge.png', '照片太大了'],
    [{ name: 'wrong.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a12345678') }, '暂不支持'],
    [{ name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([255, 216, 255]) }, '没能成功读取'],
  ]) {
    await upload(f)
    await waitText(message)
  }
  await upload('pair.png')
  await upload('plane.webp')
  await waitText('暂时没找到')
  assert.equal(await page.locator('article .metrics').count(), 0)
  await page.waitForTimeout(350)
  assert.equal(await page.locator('article').count(), 0)
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'large.jpg', { type: 'image/jpeg' }))
    document
      .querySelector('.workspace')
      .dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }))
  })
  await waitText('照片太大了')
  await upload('../samples/Teddy_bear.jpg')
  await waitText('暂时没找到')
  assert.equal(await page.locator('article .metrics').count(), 0)
  done('Format, corruption, pixel cap, rapid replacement, blank and teddy bear negatives')
  for (const [code, body, txt] of [
    [404, '', '自动识别模型尚未配置'],
    [500, '', '识别模型加载失败'],
    [200, '[]', '识别模型不兼容'],
  ]) {
    await page.reload()
    await page
      .context()
      .route('**/models/manifest.json', (route) =>
        route.fulfill({ status: code, body, contentType: 'application/json' }),
      )
    await upload('wide.jpg')
    await page.locator('.error').filter({ hasText: txt }).waitFor()
    await page.context().unroute('**/models/manifest.json')
    await click('重试')
    await waitText('找到了 1 个小猫头')
  }
  await page.evaluate(() => {
    const old = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (cb) {
      HTMLCanvasElement.prototype.toBlob = old
      cb(null)
    }
  })
  await click('更小 · ≤64 px')
  await waitText('小图暂时没能生成')
  await click('重新生成')
  await download(64)
  assert(
    network.every(
      ([u, m, b]) =>
        (u.startsWith(url) || u.startsWith('blob:' + url) || u.startsWith('edge://')) &&
        m === 'GET' &&
        !b,
    ),
  )
  done('404 / 500 / incompatible manifest / encoding failure recovery, local GETs only')
  await page.route('**/toy-sdk.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `
 window.toy={isSupport:async()=>true,getContainerState:async()=>({safeArea:{top:31}}),
 onContainerChange:()=>()=>{},saveImageToAlbum:async({base64Data})=>{window.saved=base64Data}}`,
    }),
  )
  await page.goto(url + 'toy/')
  await page.locator('.photo-cover').waitFor()
  assert.equal(await page.locator('.rank-medal:visible').count(), 0)
  await upload('wide.jpg')
  await click('保存到相册')
  await waitText('已保存到相册')
  const saved = await page.evaluate(() => window.saved)
  assert.equal((await sharp(Buffer.from(saved.split(',')[1], 'base64')).metadata()).width, 128)
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--safe-top')),
    '31px',
  )
  done('Toy bridge simulation, saveImageToAlbum PNG and safeArea')
  await page.unroute('**/toy-sdk.js')
  await page.route('**/toy-sdk.js', (r) => r.abort())
  await page.reload()
  await upload('wide.jpg')
  await download(128)
  done('Toy SDK unavailable, Web download')
  assert.deepEqual(errors, [])
  console.log('All browser checks passed')
} catch (e) {
  await shot('failure')
  console.log((await page.locator('body').innerText()).slice(-1200), errors)
  throw e
} finally {
  await writeFile(dir + '/browser.json', JSON.stringify({ report, network, errors }, null, 2))
  await browser.close()
  app.close()
}
