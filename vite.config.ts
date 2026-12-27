import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
export default defineConfig(({ mode }) => {
  const toy = mode === 'toy'
  execFileSync(process.execPath, ['scripts/prepare.mjs'], { stdio: 'inherit' })
  const yolo = existsSync('public/models/manifest.json')
  const define = { __HAS_YOLO__: JSON.stringify(yolo), __TOY__: JSON.stringify(toy) }
  return {
    base: './',
    define,
    plugins: [
      react(),
      {
        name: 'toy-sdk',
        transformIndexHtml(html) {
          return toy
            ? html.replace(
                '</head>',
                '<script async id="toySDK" src="//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js"></script></head>',
              )
            : html
        },
      },
    ],
    worker: {
      format: 'es',
      rolldownOptions: {
        output: {
          assetFileNames: (asset) =>
            asset.names.some((n) => n.endsWith('.wasm'))
              ? 'ort/runtime.wasm'
              : 'assets/[name]-[hash][extname]',
        },
      },
    },
    build: {
      target: 'es2022',
      outDir: resolve('../../output/NekoCut', toy ? 'toy' : 'web'),
      emptyOutDir: true,
      sourcemap: false,
    },
  }
})
