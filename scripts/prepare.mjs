import {
  readFileSync as read,
  writeFileSync as write,
  existsSync,
  mkdirSync,
  readdirSync,
  copyFileSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
await import('./ranks.mjs')
const file = (p) => read(p, 'utf8')
const cover = JSON.parse(file('assets/cover.json'))
if (createHash('sha256').update(read('public/cover.webp')).digest('hex') !== cover.webpSHA256)
  throw Error('封面文件已变动，请同步核实和更新 assets/cover.json 中的来源与许可。')
const xml = file('ml/frontalcatface.xml')
if (
  createHash('sha256').update(read('ml/frontalcatface.xml')).digest('hex') !==
  'ac2bac934ef24284ef8a2b2e9d8e57eef84ac1d6943b4d11e5c9e8584dc069c8'
)
  throw Error('猫脸级联模型版本不匹配')
const tags = (str, key) =>
  Array.from(str.matchAll(new RegExp('<' + key + '>([\\s\\S]*?)</' + key + '>', 'g')), (m) => m[1])
const nums = (s) => s.trim().split(/\s+/).map(Number)
const rects = tags(xml, 'rects').map((r) => tags(r, '_').map(nums))
const stages = tags(xml, 'stageThreshold').map(Number)
const blocks = tags(xml, 'weakClassifiers').map((c, i) => {
  const leaves = tags(c, 'leafValues').map(nums)
  return [
    stages[i],
    tags(c, 'internalNodes').map((s, j) => {
      const [l, r, id, threshold] = nums(s)
      if (l !== 0 || r !== -1 || !rects[id]) throw Error('unsupported cascade')
      return [threshold, ...leaves[j], ...rects[id].flat()]
    }),
  ]
})
if (!blocks.length || tags(xml, 'tilted').some(Number)) throw Error('不兼容的特征类型')
mkdirSync('public/models', { recursive: true })
write('public/models/frontal.json', JSON.stringify(blocks))
const wavs = ['tap', 'fire', 'science'].map((id) => read('assets/' + id + '.wav'))
if (
  wavs.some(
    (b) =>
      b.toString('ascii', 36, 40) !== 'data' || b.readUInt32LE(24) !== 24000 || b.readUInt16LE(22) !== 1,
  )
)
  throw Error('音效格式不兼容')
let size = 0
const cues = wavs.map((b) => {
  const start = size / 48000,
    duration = (b.length - 44) / 48000
  size += b.length - 44 + 4800
  return [start, duration]
})
const bank = Buffer.concat([
  wavs[0].subarray(0, 44),
  ...wavs.flatMap((b) => [b.subarray(44), Buffer.alloc(4800)]),
])
bank.writeUInt32LE(bank.length - 8, 4)
bank.writeUInt32LE(bank.length - 44, 40)
write('public/sounds.wav', bank)
write('src/cues.json', JSON.stringify(cues))
const packages = ['react', 'react-dom', 'scheduler', 'lucide-react']
if (existsSync('public/models/manifest.json')) {
  const d = 'node_modules/onnxruntime-web/dist/'
  const wasm = readdirSync(d).filter((n) => /^ort-wasm-[\w-]+\.wasm$/.test(n))
  if (wasm.length !== 1) throw Error('请核对 ONNX Runtime WASM 构建')
  mkdirSync('public/ort', { recursive: true })
  copyFileSync(d + wasm[0], 'public/ort/runtime.wasm')
  if (!existsSync('assets/ORT.txt')) throw Error('请补齐 ORT 版权声明')
}
write(
  'public/CREDITS.txt',
  [
    '哈基软软 NekoCut · AGPL-3.0 · Corresponding source and model weights https://github.com/NyanodaX/NekoCut\nKenney Interface Sounds CC0 1.0\nhttps://kenney.nl/assets/interface-sounds\nclick_001, drop_001, glass_001 → 24 kHz mono PCM sprite\n',
    file('assets/Kenney.txt'),
    file('assets/Rank-Credits.txt'),
    `Cover photo and Toy poster: ${cover.title}, ${cover.author}, ${cover.date}. ${cover.source}\nScaled, encoded as WebP, cropped for display and typeset on poster. Photo and adaptations ${cover.license} ${cover.licenseURL}\nInterface reference: https://github.com/Duoasa/Liquid-Glass-Design-Spec`,
    'OpenCV frontal cat face cascade, converted from XML into JSON\nhttps://github.com/opencv/opencv/blob/4.x/data/haarcascades/haarcascade_frontalcatface.xml',
    xml.split('-->')[0].split('<!--')[1],
    ...(existsSync('public/models/manifest.json')
      ? [
          file('assets/ORT.txt'),
          file('public/models/manifest.json'),
          'Ultralytics YOLO11n, locally fine-tuned and converted to ONNX. https://www.ultralytics.com/license\nOxford-IIIT Pet annotations converted to cat_head labels and dog negatives. https://creativecommons.org/licenses/by-sa/4.0/',
          file('assets/AGPL-3.0.txt'),
        ]
      : []),
    ...packages.map((p) => {
      const d = 'node_modules/' + p + '/'
      const license = readdirSync(d).find((n) => /^licen[cs]e/i.test(n))
      return p + '\n' + file(d + license)
    }),
  ].join('\n\n'),
)
