import * as ort from 'onnxruntime-web/wasm'
import { preprocess, decodeView, upright, type View } from './views.ts'
import type { Embedded } from './portable.ts'
import { type Size, type Region } from './geometry.ts'
import {
  manifest,
  fetchAsset,
  incompatible,
  loadError,
  type BreedMeta,
  type ContextMeta,
  type Manifest,
} from './contract.ts'
import { animals } from './review.ts'

async function engine(base: string, m: Manifest | ContextMeta | BreedMeta, supplied?: ArrayBuffer) {
  const bytes = supplied ?? (await (await fetchAsset(base, 'models/' + m.file)).arrayBuffer())
  if (crypto.subtle) {
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
    if (hash !== m.sha256) throw Error(incompatible)
  }
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), {
    executionProviders: ['wasm'],
  }).catch(() => {
    throw Error(loadError)
  })
  function matches(v: readonly ort.InferenceSession.ValueMetadata[], name: string, dims: number[]) {
    return (
      v.length === 1 &&
      v[0].name === name &&
      v[0].isTensor &&
      v[0].type === m.dtype &&
      String(v[0].shape) === String(dims)
    )
  }
  if (
    !matches(session.inputMetadata, m.input, m.inputShape) ||
    !matches(session.outputMetadata, m.output, m.outputShape)
  ) {
    await session.release()
    throw Error(incompatible)
  }
  return async function run<T>(rgb: Float32Array, read: (out: Float32Array) => T): Promise<T> {
    const tensor = new ort.Tensor('float32', rgb, m.inputShape)
    let output: ort.Tensor | undefined
    try {
      output = (await session.run({ [m.input]: tensor }))[m.output]
      if (!output || output.type !== 'float32' || String(output.dims) !== String(m.outputShape))
        throw Error(incompatible)
      return read(output.data as Float32Array)
    } finally {
      tensor.dispose()
      output?.dispose()
    }
  }
}
export async function loadYolo(
  base: string,
  pack?: Embedded,
  trace?: (input: Float32Array, output: Float32Array) => void,
) {
  const m = manifest(
    pack
      ? pack.manifest
      : await (await fetchAsset(base, 'models/manifest.json')).json().catch(() => null),
  )
  ort.env.wasm.numThreads = 1
  if (pack) ort.env.wasm.wasmBinary = pack.wasm
  else ort.env.wasm.wasmPaths = { wasm: new URL('ort/runtime.wasm', base).href }
  const head = await engine(base, m, pack?.weights)
  const check = m.context ? await engine(base, m.context, pack?.animals) : undefined
  const breed = m.breed ? await engine(base, m.breed, pack?.breed) : undefined
  const classify = async (rgb: Float32Array) => (breed ? breed(rgb, (a) => a.slice()) : undefined)
  const detect = async (data: ImageData, t: Region, work: Size, im: Size, view: View) => {
    const rgb = preprocess(data, t, view)
    return head(rgb, (a) => {
      trace?.(rgb, a)
      return decodeView(a, t, work, im, view)
    })
  }
  const context = async (data: ImageData, im: Size) => {
    if (!check) return { cats: [], dogs: [] }
    const t = { x: 0, y: 0, w: data.width, h: data.height }
    return check(preprocess(data, t, upright, 320), (a) => animals(a, t, im))
  }
  return Object.assign(detect, { context, classify })
}
