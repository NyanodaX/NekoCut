// Offline HTML supplies assets as inert base64 text. No file:// fetches or
// loopback server are needed. Only the first job for a new worker transfers them.
export type Embedded = {
  manifest: unknown
  weights: ArrayBuffer
  wasm: ArrayBuffer
  animals?: ArrayBuffer
  breed?: ArrayBuffer
}
function unpack(id: string): ArrayBuffer {
  const src = document.getElementById(id)?.textContent ?? ''
  const bytes = new Uint8Array(
    Math.floor(src.length / 4) * 3 - (src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0),
  )
  let offset = 0
  for (let i = 0; i < src.length; i += 65536) {
    const chunk = atob(src.slice(i, i + 65536))
    for (let j = 0; j < chunk.length; j++) bytes[offset++] = chunk.charCodeAt(j)
  }
  return bytes.buffer
}
export function embedded(): Embedded | undefined {
  const node = document.getElementById('nc-manifest')
  if (!node) return
  return {
    manifest: JSON.parse(node.textContent!),
    weights: unpack('nc-weights'),
    breed: document.getElementById('nc-breed') ? unpack('nc-breed') : undefined,
    animals: document.getElementById('nc-animals') ? unpack('nc-animals') : undefined,
    wasm: unpack('nc-wasm'),
  }
}
