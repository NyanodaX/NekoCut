import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
const dir = fileURLToPath(new URL('.', import.meta.url))
const mime = {
  js: 'text/javascript',
  json: 'application/json',
  css: 'text/css',
  html: 'text/html;charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',webp:'image/webp',
  wav: 'audio/wav',
  wasm: 'application/wasm',
  txt: 'text/plain;charset=utf-8',
}
export function serve(base, port = 0) {
  const app = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      const file = resolve(base, '.' + path + (path.endsWith('/') ? 'index.html' : ''))
      if (!file.startsWith(resolve(base) + sep)) throw Error()
      const bytes = await readFile(file)
      res.writeHead(200, {
        'Content-Type': mime[file.split('.').at(-1)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      res.end(bytes)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  return new Promise((ok, fail) =>
    app
      .once('error', fail)
      .listen(port, '127.0.0.1', () => ok({ app, url: 'http://127.0.0.1:' + app.address().port + '/' })),
  )
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve(resolve(dir, 'web'), Number(process.env.NEKOCUT_PORT || 0))
  console.log('哈基软软 NekoCut  ' + url + '   关闭此窗口停止服务')
  if (process.argv.includes('--open')) execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url])
}
