import sharp from 'sharp'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
export const cache = resolve('../../缓存/NekoCut'),
  samples = resolve(cache, 'samples'),
  dir = resolve(cache, 'qa')
export async function fixtures() {
  await mkdir(dir, { recursive: true })
  const base = (w, h, color) => sharp({ create: { width: w, height: h, channels: 3, background: color } })
  const panel = (w, h) => base(w, h, '#ededec')
  const cat = await sharp(samples + '/Cat03.jpg')
    .resize(960, 960)
    .png()
    .toBuffer()
  const second = await sharp(samples + '/Cat_August_2010-4.jpg')
    .extract({ left: 2120, top: 280, width: 960, height: 960 })
    .png()
    .toBuffer()
  await panel(1920, 1080)
    .composite([
      { input: cat, left: 0, top: 60 },
      { input: second, left: 960, top: 60 },
    ])
    .png()
    .toFile(dir + '/pair.png')
  await panel(1920, 1080)
    .composite([{ input: await sharp(second).resize(110).png().toBuffer(), left: 1270, top: 468 }])
    .jpeg({ quality: 98 })
    .toFile(dir + '/tiny.jpg')
  await panel(1920, 1080)
    .composite([{ input: cat, left: 490, top: 60 }])
    .jpeg({ quality: 96 })
    .toFile(dir + '/wide.jpg')
  await sharp(dir + '/wide.jpg')
    .rotate(270)
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 98 })
    .toFile(dir + '/oriented.jpg')
  await base(180, 90, '#122548')
    .webp({ lossless: true })
    .toFile(dir + '/plane.webp')
  await base(4096, 3000, '#ffffff')
    .png()
    .toFile(dir + '/huge.png')
  await sharp(samples + '/Cat_poster_1.jpg')
    .resize(1920)
    .jpeg()
    .toFile(dir + '/montage.jpg')
}
