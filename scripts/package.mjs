import { offline } from './offline.mjs'
import {
  readFileSync as read,
  writeFileSync as write,
  readdirSync,
  mkdirSync,
  copyFileSync,
  statSync,
  existsSync,
  unlinkSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { chromium } from 'playwright-core'
const out = resolve('../../output/NekoCut'),
  root = out + '/toy/'
// Do not distribute the legacy cascade with the single-class build.
for (const target of ['web', 'toy']) {
  const models = resolve(out, target, 'models')
  const config = resolve(models, 'manifest.json')
  if (!existsSync(config)) continue
  const m = JSON.parse(read(config, 'utf8'))
  assert.equal(
    createHash('sha256')
      .update(read(resolve(models, m.file)))
      .digest('hex'),
    m.sha256,
  )
  if (m.context)
    assert.equal(
      createHash('sha256')
        .update(read(resolve(models, 'animals.bin')))
        .digest('hex'),
      m.context.sha256,
    )
  if (m.breed)
    assert.equal(
      createHash('sha256')
        .update(read(resolve(models, 'breed.bin')))
        .digest('hex'),
      m.breed.sha256,
    )
  const legacy = resolve(models, 'frontal.json')
  if (existsSync(legacy)) unlinkSync(legacy)
}
for (const dir of ['web', 'toy']) {
  const old = resolve(out, dir, 'portrait.svg')
  if (existsSync(old)) unlinkSync(old)
}
const zip = {}
let size = 0
for (const path of readdirSync(root, { recursive: true })) {
  if (statSync(root + path).isDirectory()) continue
  const name = path.replaceAll('\\', '/')
  assert(
    /^(?:(?:assets|models|ort)\/)?[\w.-]+\.(html|css|js|json|bin|wasm|webp|png|svg|wav|txt)$/.test(name),
    name,
  )
  const b = read(root + path)
  zip[name] = new Uint8Array(b)
  size += b.length
}
const src = read(root + 'index.html', 'utf8')
assert(src.includes('id="toySDK"') && zip['index.html'].length < 1e6)
assert(!read(out + '/web/index.html', 'utf8').includes('toy-sdk.js'))
for (const [, path] of src.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (path === '//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js') continue
  assert(path.startsWith('./') && zip[path.slice(2)], path)
}
assert(size < 50e6 && Object.keys(zip).length < 2000)
const bytes = zipSync(zip, { level: 9, mtime: new Date(2026, 11, 27) })
for (const [name, b] of Object.entries(unzipSync(bytes))) assert.deepEqual(b, zip[name])
write(out + '/NekoCut-Toy.zip', bytes)
copyFileSync('scripts/serve.mjs', out + '/serve.mjs')
write(
  out + '/启动哈基软软.cmd',
  '@echo off\r\ncd /d "%~dp0"\r\nnode serve.mjs --open\r\nif errorlevel 1 pause\r\n',
  'ascii',
)
const meta = {
  sha256: createHash('sha256').update(bytes).digest('hex'),
  files: Object.keys(zip),
  unpacked: size,
  zip: bytes.length,
  index: zip['index.html'].length,
}
console.log(meta)
write(out + '/包体检查.json', JSON.stringify(meta, null, 2))
mkdirSync(out + '/投稿素材', { recursive: true })
const path = out + '/投稿素材/'
const art = 'data:image/webp;base64,' + read('public/cover.webp').toString('base64')
const cover = JSON.parse(read('assets/cover.json', 'utf8'))
const icon = 'data:image/svg+xml;base64,' + read('public/mark.svg').toString('base64')
const squareIcon =
  'data:image/svg+xml;base64,' +
  Buffer.from(read('public/mark.svg', 'utf8').replace('rx="37"', 'rx="0"')).toString('base64')
const browser = await chromium.launch(
  process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'msedge' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  await page.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    *{margin:0}body{color:#252039;font-family:"Microsoft YaHei",system-ui,sans-serif}
    main{position:relative;width:1200px;height:900px;background:#f3efff url("${art}") center/cover}
    h1{position:absolute;top:93px;left:78px;font-size:105px;letter-spacing:2px}
    strong{position:absolute;display:flex;align-items:center;gap:11px;top:45px;left:82px;font:800 34px 'Segoe UI';letter-spacing:-2px}
    p{position:absolute;bottom:125px;left:0;width:100%;text-align:center;font-size:42px;font-weight:600}
    small{position:absolute;bottom:21px;left:0;width:100%;text-align:center;color:#4a4662;font:17px/1.55 "Segoe UI","Microsoft YaHei",sans-serif}
    </style><main><strong><img src="${icon}" width="48">NekoCut</strong><h1>哈基软软</h1><p>你家猫，是团子派还是面包派？</p><small>${cover.title} · ${cover.author}　/　裁切与排版 · ${cover.license}<br>${cover.source}　·　${cover.licenseURL}</small></main></html>`)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.images].map((img) => img.decode()))
  })
  assert.equal(
    await page.locator('small').evaluate((e) => e.scrollWidth <= e.clientWidth && e.offsetHeight < 65),
    true,
    'Poster credit overflow',
  )
  await page.screenshot({ path: path + 'poster.jpg', type: 'jpeg', quality: 94 })
  await page.setViewportSize({ width: 500, height: 500 })
  await page.setContent(
    `<style>body{background:linear-gradient(150deg,#a487ff,#7753eb 52%,#5933c9);margin:0;display:grid;place-items:center}img{width:500px}</style><img src="${squareIcon}">`,
  )
  await page.screenshot({ path: path + 'icon.png' })
} finally {
  await browser.close()
}
for (const [key, w, h] of [
  ['poster.jpg', 1200, 900],
  ['icon.png', 500, 500],
]) {
  const m = await sharp(path + key).metadata()
  assert(m.width === w && m.height === h && statSync(path + key).size < 512000)
}

offline()
