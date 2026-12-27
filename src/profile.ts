import { clamp, type Size, type Box } from './geometry.ts'
import { preprocess } from './views.ts'
const breeds = [
  '阿比西尼亚猫',
  '孟加拉猫',
  '伯曼猫',
  '孟买猫',
  '英国短毛猫',
  '埃及猫',
  '缅因猫',
  '波斯猫',
  '布偶猫',
  '俄罗斯蓝猫',
  '暹罗猫',
  '斯芬克斯猫',
]
export const axes = ['圆润度', '绒毛感', '光影感', '上镜度']
export function rank(score: number) {
  return score >= 97 ? 'SSS' : score >= 94 ? 'SS' : score >= 90 ? 'S' : 'A'
}
export type Profile = {
  grade: string
  title: string
  color: string
  score: number
  values: number[]
  breed?: string
}
export function comment(p: Profile) {
  const messages: Record<string, string[]> = {
    团子: ['糯米团子已成形，轻拿轻放。', '揉圆了，还是一只猫。', '这颗团子，馅儿是呼噜声。'],
    面包: ['刚出炉，会踩奶，暂不接受切片。', '这块面包自己会和面。', '烤得正好，闻起来是太阳的味道。'],
    毛球: ['一碰就呼噜的限量款毛球。', '今日份掉毛，全部算作撒娇。', '蓬松到镜头都快装不下啦。'],
    布丁: ['晃了晃，耳朵先动了。', '这份布丁，自带小脾气。', '看一眼就回甘，甜度刚刚好。'],
  }
  const lines = messages[p.title.slice(-2)]
  return lines?.[(p.values[0] + p.values[2]) % lines.length] ?? '今日份可爱，已签收。'
}
export function coat(
  orange: number,
  white: number,
  black: number,
  sat: number,
  light: number,
  stripes: number,
) {
  if (orange > 0.12 && white > 0.18 && black > 0.16 && orange < 0.54) return '三花'
  if (orange > 0.31 && white > 0.28) return '橘白'
  if (orange > 0.26) return '橘'
  if (white > 0.48 && black < 0.12) return '白'
  if (black > 0.27 && white > 0.2) return '奶牛'
  if (black > 0.52 || light < 0.24) return '黑'
  if (stripes > 0.23 && light < 0.71 && sat > 0.1) return '狸'
  if (sat < 0.115 && light < 0.65) return '灰'
  return '猫猫'
}
function breedGuess(a?: Float32Array, b?: Float32Array) {
  if (!a || !b) return
  const index = (v: Float32Array) => v.indexOf(Math.max(...v))
  const k = index(a)
  if (k < 0 || k !== index(b)) return
  const logits = a.map((x, i) => (x + b[i]) / 2)
  const score = 1 / logits.reduce((sum, x) => sum + Math.exp(x - logits[k]), 0)
  return score >= 0.72 ? breeds[k] : undefined
}
export function assess(rgb: Float32Array, ratio: number, detail: number, breed?: string): Profile {
  const N = 224 * 224
  let sum = 0,
    sum2 = 0,
    sat = 0,
    n = 0,
    orange = 0,
    white = 0,
    black = 0,
    edges = 0,
    texture = 0,
    exposed = 0
  const gray = (i: number) => 0.299 * rgb[i] + 0.587 * rgb[i + N] + 0.114 * rgb[i + 2 * N]
  // The central oval excludes most corners, background and virtual padding.
  for (let y = 27; y < 202; y += 2)
    for (let x = 20; x < 204; x += 2) {
      if (((x - 112) / 87) ** 2 + ((y - 119) / 81) ** 2 > 1) continue
      const i = y * 224 + x,
        r = rgb[i],
        g = rgb[i + N],
        b = rgb[i + 2 * N]
      const l = gray(i),
        s = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(0.01, r, g, b)
      n++
      sum += l
      sum2 += l * l
      sat += s
      if (l > 0.085 && l < 0.95) exposed++
      if (l > 0.36 && r > g * 1.12 && g > b * 1.17 && r - b > 0.21 && s > 0.28) orange++
      if (l > 0.69 && s < 0.185) white++
      if (l < 0.23 && s < 0.4) black++
      const grad = Math.abs(gray(i + 2) - gray(i - 2)) + Math.abs(gray(i + 448) - gray(i - 448))
      if (grad > 0.14) edges++
      texture += Math.min(
        0.16,
        Math.abs(4 * l - gray(i - 1) - gray(i + 1) - gray(i - 224) - gray(i + 224)),
      )
    }
  const mean = sum / n,
    sd = Math.sqrt(Math.max(0, sum2 / n - mean ** 2)),
    fur = clamp(texture / n / 0.07, 0, 1)
  const color = coat(orange / n, white / n, black / n, sat / n, mean, edges / n)
  const round = Math.exp(-2.1 * Math.abs(Math.log(ratio / 1.02)))
  const lighting = 0.55 * (exposed / n) + 0.45 * (1 - Math.min(1, Math.abs(mean - 0.55) * 2))
  const textureScore = 0.6 * fur + 0.4 * clamp(edges / n / 0.5, 0, 1)
  const focus =
    0.48 * clamp(sd / 0.225, 0, 1) +
    0.32 * clamp(detail / 205, 0, 1) +
    0.2 * clamp(texture / n / 0.053, 0, 1)
  const values = [round, textureScore, lighting, focus].map((x) =>
    Math.round(85 + 15 * Math.pow(clamp(x, 0, 1), 1.5)),
  )
  const score = Math.round(values.reduce((x, y) => x + y) / 4)
  const prefix =
    textureScore > 0.79
      ? '绒蓬蓬'
      : textureScore > 0.6
        ? '毛茸茸'
        : lighting > 0.81
          ? '软乎乎'
          : mean < 0.34
            ? '糯叽叽'
            : '暖融融'
  const suffix = ratio > 1.12 ? '面包' : round > 0.8 ? '团子' : textureScore > 0.55 ? '毛球' : '布丁'
  return { color, title: prefix + color + suffix, score, values, grade: rank(score), breed }
}
export async function profile(
  pixels: ImageData,
  im: Size,
  b: Box,
  classify: (x: Float32Array) => Promise<Float32Array | undefined>,
) {
  const sx = pixels.width / im.w,
    sy = pixels.height / im.h,
    w = b.x2 - b.x1,
    h = b.y2 - b.y1
  const edge = Math.round(1.16 * Math.max(w * sx, h * sy))
  const tw = Math.max(1, Math.min(edge, pixels.width)),
    th = Math.max(1, Math.min(edge, pixels.height))
  const t = {
    w: tw,
    h: th,
    x: clamp(Math.round(((b.x1 + b.x2) * sx - tw) / 2), 0, pixels.width - tw),
    y: clamp(Math.round(((b.y1 + b.y2) * sy - th) / 2), 0, pixels.height - th),
  }
  const rgb = preprocess(pixels, t, { angle: 0 }, 224)
  const guess =
    Math.min(w, h) < 76
      ? undefined
      : breedGuess(
          await classify(rgb),
          await classify(preprocess(pixels, t, { angle: 0, mirror: true }, 224)),
        )
  return assess(rgb, w / h, Math.min(w, h), guess)
}
