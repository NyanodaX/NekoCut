import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

// Completely standalone version for file://. Keep the Toy bundle separately deployable.
export function offline() {
  const out = resolve('../../output/NekoCut')
  const web = out + '/web/'
  const yolo = existsSync(web + 'models/manifest.json')
  const source = (path) => readFileSync(web + path, 'utf8')
  const data = (mime, buffer) => 'data:' + mime + ';base64,' + buffer.toString('base64')
  const resource = (path, mime) => data(mime, readFileSync(web + path))
  const files = readdirSync(web + 'assets')
  const find = (pattern) => {
    const list = files.filter((f) => pattern.test(f))
    assert.equal(list.length, 1)
    return list[0]
  }
  const name = find(/^detect\.worker-.*\.js$/)
  const worker = source('assets/' + name)
  assert(worker.includes(yolo ? 'models/manifest.json' : 'models/frontal.json'))
  const code = yolo
    ? worker
    : worker.replace('models/frontal.json', resource('models/frontal.json', 'application/json'))
  let main = source('assets/' + find(/^index-.*\.js$/))
  assert(main.includes(name))
  main = main.replace(name, data('text/javascript', Buffer.from(code)))
  let html = source('index.html')
  for (const f of ['mark.svg', 'cover.webp', 'ranks.png', 'sounds.wav']) {
    const u = resource(
      f,
      f.endsWith('png')
        ? 'image/png'
        : f.endsWith('svg')
          ? 'image/svg+xml'
          : f.endsWith('webp')
            ? 'image/webp'
            : 'audio/wav',
    )
    assert(main.includes('./' + f) || html.includes('./' + f))
    main = main.replaceAll('./' + f, u)
    html = html.replaceAll('./' + f, u)
  }
  const tag = (id, txt) =>
    '<script id="nc-' + id + '" type="application/octet-stream">' + txt + '</script>'
  const payload = yolo
    ? tag('manifest', source('models/manifest.json').replaceAll('<', '\\u003c')) +
      tag(
        'weights',
        readFileSync(web + 'models/' + JSON.parse(source('models/manifest.json')).file).toString(
          'base64',
        ),
      ) +
      (existsSync(web + 'models/animals.bin')
        ? tag('animals', readFileSync(web + 'models/animals.bin').toString('base64'))
        : '') +
      (existsSync(web + 'models/breed.bin')
        ? tag('breed', readFileSync(web + 'models/breed.bin').toString('base64'))
        : '') +
      tag('wasm', readFileSync(web + 'ort/runtime.wasm').toString('base64'))
    : ''
  const licenses = source('CREDITS.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const css = source('assets/' + find(/\.css$/))
  html = html
    .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css + '</style>')
    .replace(
      /<script type="module"[^>]+><\/script>/,
      () => '<script type="module">' + main.replace(/<\/script/gi, '<\\/script') + '</script>',
    )
    .replace('</body>', () => payload + '<pre hidden>' + licenses + '</pre></body>')
  assert(
    !html.includes('src="./assets/') &&
      html.includes('<style>') &&
      html.includes('data:text/javascript;base64,'),
  )
  writeFileSync(out + '/哈基软软 NekoCut.html', html)
  // Refresh the previous shortcut too, so pinned local tabs do not load v1.
  writeFileSync(out + '/猫软软 NekoCut.html', html)
}
