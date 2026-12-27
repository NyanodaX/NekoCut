import { side, workSize, type Crop, type Cap, type Size } from './geometry.ts'

export type Photo = Size & { img: HTMLImageElement; url: string; requestId: number }
export type Output = { blob: Blob; r: number }
export const PADDING = '#F7F6F3'
const bad = '这张照片没能成功读取，请换一张试试。'
const large = '这张照片太大了，请先缩小后再试。'
const format = '暂不支持这种图片格式，请使用 JPEG、PNG 或静态 WebP。'
function check(w: number, h: number) {
  if (!w || !h) throw Error(bad)
  if (w * h > 12_000_000) throw Error(large)
}
// Inspect container signatures and chunk boundaries before asking the browser to decode.
export function inspect(bytes: ArrayBuffer) {
  const v = new DataView(bytes),
    n = v.byteLength
  const tag = (p: number) => String.fromCharCode(...new Uint8Array(bytes, p, 4))
  if (n < 12) throw Error(bad)
  if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) {
    if (n < 33 || tag(12) !== 'IHDR') throw Error(bad)
    check(v.getUint32(16), v.getUint32(20))
    for (let p = 8; p + 12 <= n; p += 12 + v.getUint32(p)) {
      if (tag(p + 4) === 'acTL') throw Error(format)
      if (tag(p + 4) === 'IDAT') return 'image/png'
    }
  } else if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    let sized = false
    for (let p = 12; p + 8 <= n;) {
      const k = tag(p),
        len = v.getUint32(p + 4, true),
        d = p + 8
      if (d + len > n) throw Error(bad)
      if (k === 'ANIM' || k === 'ANMF') throw Error(format)
      if (k === 'VP8X' && len >= 10) {
        if (v.getUint8(d) & 2) throw Error(format)
        check((v.getUint32(d + 4, true) & 0xffffff) + 1, (v.getUint32(d + 6, true) >>> 8) + 1)
        sized = true
      }
      if (k === 'VP8 ' && len >= 10) {
        check(v.getUint16(d + 6, true) & 16383, v.getUint16(d + 8, true) & 16383)
        sized = true
      }
      if (k === 'VP8L' && len >= 5) {
        const z = v.getUint32(d + 1, true)
        check(1 + (z & 16383), 1 + ((z >>> 14) & 16383))
        sized = true
      }
      p = d + len + (len % 2)
    }
    if (sized) return 'image/webp'
  } else if (v.getUint16(0) === 0xffd8) {
    for (let p = 2; p + 9 <= n;) {
      if (v.getUint8(p++) !== 255) break
      while (p < n && v.getUint8(p) === 255) p++
      if (p + 8 > n) break
      const flag = v.getUint8(p++),
        len = v.getUint16(p)
      if (len < 2 || p + len > n) throw Error(bad)
      if (flag >= 192 && flag <= 207 && ![196, 200, 204].includes(flag)) {
        check(v.getUint16(p + 5), v.getUint16(p + 3))
        return 'image/jpeg'
      }
      p += len
    }
  } else throw Error(format)
  throw Error(bad)
}
export async function loadPhoto(file: File, requestId: number): Promise<Photo> {
  if (file.size > 20 * 1024 * 1024) throw Error(large)
  const type = inspect(await file.arrayBuffer())
  const url = URL.createObjectURL(file.slice(0, file.size, type))
  // Both canvas.drawImage and preview use this same EXIF-aware decoded image.
  const img = new Image()
  img.src = url
  try {
    await img.decode()
    const w = img.naturalWidth,
      h = img.naturalHeight
    check(w, h)
    return { img, w, h, url, requestId }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw Error(e instanceof Error && e.message === large ? large : bad)
  }
}
function context(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('无法创建画布')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}
export function workPixels(photo: Photo) {
  const { w, h } = workSize(photo)
  const ctx = context(w, h)
  ctx.fillStyle = PADDING
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(photo.img, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}
export async function encode(photo: Photo, crop: Crop, cap: Cap): Promise<Output> {
  const { x, y, s } = crop,
    r = side(s, cap),
    k = r / s,
    ctx = context(r, r)
  const l = Math.max(0, x),
    t = Math.max(0, y)
  const w = Math.min(photo.w, x + s) - l,
    h = Math.min(photo.h, y + s) - t
  if (!(w > 0 && h > 0)) throw Error('无效裁剪区域')
  ctx.fillStyle = PADDING
  ctx.fillRect(0, 0, r, r)
  ctx.drawImage(photo.img, l, t, w, h, (l - x) * k, (t - y) * k, w * k, h * k)
  const blob = await new Promise<Blob>((ok, fail) =>
    ctx.canvas.toBlob((b) => (b?.type === 'image/png' ? ok(b) : fail(Error('PNG'))), 'image/png'),
  )
  return { blob, r }
}
export const filename = (index: number, r: number) =>
  'nekocut-cat-' + String(index).padStart(2, '0') + '-' + r + 'x' + r + '.png'
