export const spec = {
  architecture: 'YOLO11n',
  classes: ['cat_head'],
  inputShape: [1, 3, 640, 640],
  outputShape: [1, 5, 8400],
  dtype: 'float32',
  layout: 'NCHW',
  color: 'RGB',
  divisor: 255,
  pad: 114,
  resize: 'letterbox-center',
  boxes: 'cxcywh-pixels',
  scores: 'activated',
  nms: false,
}
export const incompatible = '识别模型不兼容，请检查模型版本和输入输出格式。'
export const absent = '自动识别模型尚未配置，可先手动裁剪。'
export const loadError = '识别模型加载失败，请重试。'
export const contextSpec = {
  file: 'animals.bin',
  architecture: 'YOLO11n',
  classes: ['cat', 'dog'],
  input: 'images',
  output: 'animals',
  inputShape: [1, 3, 320, 320],
  outputShape: [1, 6, 2100],
  dtype: 'float32',
  opset: 17,
}
export type ContextMeta = typeof contextSpec & { sha256: string; source: string; license: string }
export const breedSpec = {
  file: 'breed.bin',
  classes: [
    'Abyssinian',
    'Bengal',
    'Birman',
    'Bombay',
    'British_Shorthair',
    'Egyptian_Mau',
    'Maine_Coon',
    'Persian',
    'Ragdoll',
    'Russian_Blue',
    'Siamese',
    'Sphynx',
  ],
  input: 'portrait',
  output: 'logits',
  inputShape: [1, 3, 224, 224],
  outputShape: [1, 12],
  dtype: 'float32',
  opset: 17,
}
export type BreedMeta = typeof breedSpec & { sha256: string; source: string; license: string }
export type Manifest = typeof spec & {
  context?: ContextMeta
  breed?: BreedMeta
  input: string
  output: string
  version: string
  file: string
  opset: number
  source: string
  license: string
  exporter: string
  sha256: string
}
export function manifest(data: unknown): Manifest {
  const m = data as Manifest
  if (
    !m ||
    Object.entries(spec).some(([k, v]) => JSON.stringify(m[k as keyof Manifest]) !== JSON.stringify(v)) ||
    !Number.isInteger(m.opset) ||
    m.opset < 1 ||
    !/^[a-z0-9_-]+\.bin$/i.test(m.file) ||
    !/^[a-f0-9]{64}$/.test(m.sha256) ||
    [m.input, m.output, m.version, m.source, m.license, m.exporter].some(
      (v) => typeof v !== 'string' || !v.trim(),
    )
  )
    throw Error(incompatible)
  if (m.context !== undefined) {
    const a = m.context
    if (
      !a ||
      Object.entries(contextSpec).some(
        ([k, v]) => JSON.stringify(a[k as keyof ContextMeta]) !== JSON.stringify(v),
      ) ||
      !/^[a-f0-9]{64}$/.test(a.sha256) ||
      !a.source ||
      !a.license
    )
      throw Error(incompatible)
  }
  if (m.breed !== undefined) {
    const a = m.breed
    if (
      !a ||
      Object.entries(breedSpec).some(
        ([k, v]) => JSON.stringify(a[k as keyof BreedMeta]) !== JSON.stringify(v),
      ) ||
      !/^[a-f0-9]{64}$/.test(a.sha256) ||
      !a.source ||
      !a.license
    )
      throw Error(incompatible)
  }
  return m
}
export async function fetchAsset(base: string, path: string) {
  const res = await fetch(new URL(path, base), { credentials: 'omit', redirect: 'error' }).catch(() => {
    throw Error(loadError)
  })
  if (res.status === 404 || res.headers.get('Content-Type')?.includes('text/html')) throw Error(absent)
  if (!res.ok) throw Error(loadError)
  return res
}
