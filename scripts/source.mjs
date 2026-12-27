// Source archive is kept separate from both distributable web builds.
import { readFileSync as read, readdirSync, statSync, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { zipSync, unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const root = 'work/NekoCut/'
const files = {}
const add = (name) => {
  const data = read(name)
  assert(!/(^|\/)(node_modules|\.git|__pycache__|\.env|\.npmrc)(\/|$)/i.test(name))
  assert(
    ['public/cover.webp', 'public/ranks.png'].includes(name) ||
      !/\.(?:jpe?g|png|webp|map|log|tar|gz)$/i.test(name),
  )
  assert(
    !data.includes('codex-' + 'clipboard-') &&
      !data.includes('C:' + String.fromCharCode(92) + 'Users' + String.fromCharCode(92)),
    name,
  )
  files[root + name] = new Uint8Array(data)
}
for (const name of [
  'package.json',
  'package-lock.json',
  'index.html',
  'tsconfig.json',
  'vite.config.ts',
  'README.md',
  'LICENSE',
  '.gitignore',
  '.gitattributes',
  'public/mark.svg',
  'public/ranks.png',
  'public/cover.webp',
  'public/CREDITS.txt',
  'public/models/cat-head.bin',
  'public/models/animals.bin',
  'public/models/breed.bin',
  'public/models/manifest.json',
])
  add(name)
for (const base of ['src', 'assets', 'ml', 'scripts', 'tests', 'docs']) {
  for (const f of readdirSync(base, { recursive: true })) {
    const path = base + '/' + f.replaceAll('\\', '/')
    if (statSync(path).isFile() && /\.(?:py|mjs|ts|tsx|css|json|md|wav|txt|xml|yaml|csv|pt)$/.test(path))
      add(path)
  }
}
assert(files[root + 'ml/run/best.pt'])
const data = zipSync(files, { level: 6 })
const check = unzipSync(data)
for (const [k, b] of Object.entries(files)) assert.deepEqual(check[k], b)
write(resolve('../../output/NekoCut/NekoCut-Source.zip'), data)
console.log(Object.keys(files).length, data.length, createHash('sha256').update(data).digest('hex'))
