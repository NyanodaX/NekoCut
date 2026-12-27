// Joseph Howse's 24x24 upright cat face cascade, evaluated on a grayscale pyramid.
// See public/CREDITS.txt. Votes are overlapping windows, never probabilities.
import { iou, nms, type Box, type Region, type Size } from './geometry.ts'
export type Cascade = [number, number[][]][]
type Group = Box & { count: number }
function cluster(raw: Box[], threshold: number) {
  const groups: Group[] = []
  for (const b of raw) {
    const found = groups.find((a) => iou(a, b) > 0.44)
    if (!found) {
      groups.push({ ...b, count: 1 })
      continue
    }
    const n = ++found.count
    for (const k of ['x1', 'y1', 'x2', 'y2'] as const) found[k] += (b[k] - found[k]) / n
  }
  return nms(
    groups
      .filter((b) => b.count >= threshold)
      .map((b) => {
        const s = b.x2 - b.x1
        // The Haar window describes a face. Include ears, chin and cheeks for framing.
        return {
          x1: b.x1 - 0.07 * s,
          y1: b.y1 - 0.33 * s,
          x2: b.x2 + 0.07 * s,
          y2: b.y2 + 0.04 * s,
          score: b.count,
        }
      }),
  )
}
function prepare(cascade: Cascade, stride: number) {
  const coeff: number[] = [],
    ends: number[] = [],
    thresholds: number[] = []
  for (const [thr, trees] of cascade) {
    for (const [limit, yes, no, ...rects] of trees) {
      coeff.push(limit, yes, no)
      for (let i = 0; i < 15; i += 5) {
        if (i >= rects.length) {
          coeff.push(0, 0, 0, 0, 0)
          continue
        }
        const [x, y, w, h, weight] = rects.slice(i, i + 5),
          tl = x + y * stride
        coeff.push(tl, tl + w, tl + h * stride, tl + h * stride + w, weight)
      }
    }
    thresholds.push(thr)
    ends.push(coeff.length)
  }
  return { a: Float64Array.from(coeff), o: Int32Array.from(coeff), ends, thresholds }
}
function scan(cascade: Cascade, gray: Uint8Array, t: Size, fine: boolean, threshold: number) {
  const max = fine ? 512 : 384
  const base = Math.max(1, Math.max(t.w, t.h) / max)
  const stride = Math.floor(t.w / base) + 2,
    length = stride * (Math.floor(t.h / base) + 2)
  const sum = new Int32Array(length),
    sq = new Float64Array(length)
  const { a, o, ends, thresholds } = prepare(cascade, stride)
  const raw: Box[] = []
  for (let scale = base; 24 * scale <= Math.min(t.w, t.h); scale *= fine ? 1.065 : 1.09) {
    const w = Math.floor(t.w / scale),
      h = Math.floor(t.h / scale)
    const steps = new Int32Array(w),
      frac = new Float32Array(w)
    for (let x = 0; x < w; x++) {
      const k = (x + 0.5) * scale - 0.5
      steps[x] = Math.min(t.w - 2, k | 0)
      frac[x] = k - steps[x]
    }
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) * scale - 0.5,
        iy = Math.min(t.h - 2, v | 0),
        f = v - iy
      let s = 0,
        q = 0,
        idx = (y + 1) * stride + 1
      for (let x = 0; x < w; x++, idx++) {
        const id = iy * t.w + steps[x],
          r = frac[x]
        const top = gray[id] * (1 - r) + gray[id + 1] * r,
          bot = gray[id + t.w] * (1 - r) + gray[id + 1 + t.w] * r
        const g = Math.round(top + (bot - top) * f)
        s += g
        q += g * g
        sum[idx] = s + sum[idx - stride]
        sq[idx] = q + sq[idx - stride]
      }
    }
    const step = w * h > 16000 ? 2 : 1
    for (let y = 0; y <= h - 24; y += step) {
      nx: for (let x = 0; x <= w - 24; x += step) {
        const i = y * stride + x,
          l = i + stride + 1,
          b = l + 22 * stride
        const s = sum[l] - sum[l + 22] - sum[b] + sum[b + 22]
        const variance = 484 * (sq[l] - sq[l + 22] - sq[b] + sq[b + 22]) - s * s
        if (variance < 484 * 484 * 16) continue
        const norm = Math.sqrt(variance)
        let j = 0
        for (let stage = 0; stage < ends.length; stage++) {
          let value = 0
          for (; j < ends[stage]; j += 18) {
            let response =
              o[j + 7] * (sum[i + o[j + 3]] - sum[i + o[j + 4]] - sum[i + o[j + 5]] + sum[i + o[j + 6]]) +
              o[j + 12] *
                (sum[i + o[j + 8]] - sum[i + o[j + 9]] - sum[i + o[j + 10]] + sum[i + o[j + 11]])
            if (o[j + 17])
              response +=
                o[j + 17] *
                (sum[i + o[j + 13]] - sum[i + o[j + 14]] - sum[i + o[j + 15]] + sum[i + o[j + 16]])
            value += response < a[j] * norm ? a[j + 1] : a[j + 2]
          }
          if (value < thresholds[stage]) continue nx
        }
        if (raw.length < 3000)
          raw.push({ x1: x * scale, y1: y * scale, x2: (x + 24) * scale, y2: (y + 24) * scale, score: 1 })
      }
    }
  }
  return cluster(raw, threshold)
}

export function frontal(
  cascade: Cascade,
  pixels: Uint8ClampedArray,
  image: Size,
  t: Region,
  fine: boolean,
) {
  // Average source pixels before the pyramid. Point sampling loses eyes in small faces.
  const ratio = Math.max(1, Math.max(t.w, t.h) / (fine ? 512 : 304))
  const w = Math.round(t.w / ratio),
    h = Math.round(t.h / ratio)
  if (Math.min(w, h) < 24) return []
  const gray = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.round((y * t.h) / h),
      y1 = Math.round(((y + 1) * t.h) / h)
    for (let x = 0; x < w; x++) {
      const x0 = Math.round((x * t.w) / w),
        x1 = Math.round(((x + 1) * t.w) / w)
      let total = 0
      for (let yy = y0; yy < y1; yy++) {
        let p = ((t.y + yy) * image.w + t.x + x0) * 4
        for (let xx = x0; xx < x1; xx++, p += 4)
          total += 77 * pixels[p] + 150 * pixels[p + 1] + 29 * pixels[p + 2]
      }
      gray[y * w + x] = Math.round(total / ((x1 - x0) * (y1 - y0) * 256))
    }
  }
  const hits = scan(cascade, gray, { w, h }, fine, fine ? 8 : 7)
  // Roll compensation for tilted faces. Map centres back, retain square coverage.
  if (!fine)
    for (const angle of [0.35, -0.35]) {
      const c = Math.cos(angle),
        s = Math.sin(angle)
      const rw = Math.ceil(w * c + h * Math.abs(s)),
        rh = Math.ceil(w * Math.abs(s) + h * c)
      const small = Math.min(1, 376 / Math.max(rw, rh)),
        aw = Math.floor(rw * small),
        ah = Math.floor(rh * small)
      const rot = new Uint8Array(aw * ah).fill(128)
      const back = (x: number, y: number) => [
        w / 2 + ((x - aw / 2) * c + (y - ah / 2) * s) / small,
        h / 2 + ((y - ah / 2) * c - (x - aw / 2) * s) / small,
      ]
      for (let y = 0; y < ah; y++)
        for (let x = 0; x < aw; x++) {
          const [a, b] = back(x + 0.5, y + 0.5)
          if (a >= 0 && b >= 0 && a < w && b < h) rot[y * aw + x] = gray[(b | 0) * w + (a | 0)]
        }
      for (const b of scan(cascade, rot, { w: aw, h: ah }, false, 7)) {
        const [x, y] = back((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2),
          r = ((b.y2 - b.y1) * 0.52) / small
        hits.push({ x1: x - r, y1: y - r, x2: x + r, y2: y + r, score: b.score })
      }
    }
  return nms(hits).map((b) => ({
    x1: (b.x1 * t.w) / w,
    x2: (b.x2 * t.w) / w,
    y1: (b.y1 * t.h) / h,
    y2: (b.y2 * t.h) / h,
    score: b.score,
  }))
}

