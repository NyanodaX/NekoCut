import { readFileSync } from 'node:fs'
import sharp from 'sharp'
const icons = JSON.parse(readFileSync('assets/rank-icons.json', 'utf8'))
const rows = [
  ['A', 'star-medal', '#b9f8ff', '#5cbdff', '#4880ff', '#353995'],
  ['S', 'cut-diamond', '#f2ddff', '#bd89ff', '#8254ff', '#502397'],
  ['SS', 'laurel-crown', '#fff0fb', '#ff91c9', '#ff529c', '#a42e75'],
  ['SSS', 'crown', '#fffab1', '#ffcd45', '#ff8735', '#b4365d'],
]
const A = 'M0 101L30 10Q33 1 42 1H59Q67 1 69 10L97 101H67L62 83H35L29 101ZM41 61H57L50 29Z'
const S =
  'M82 14Q65 -1 41 0C18 0 4 12 4 31C4 52 22 58 39 62C51 65 56 67 56 73Q56 81 43 81Q28 81 13 68L0 87Q16 103 43 103C69 103 85 91 85 70C85 49 68 42 50 38C39 35 32 33 32 28Q32 21 43 21Q56 21 70 32Z'
const spark = (x, y, s) =>
  '<path transform="translate(' +
  x +
  ' ' +
  y +
  ') scale(' +
  s +
  ')" d="M0 -15Q2 -2 12 0Q2 2 0 15Q-2 2 -12 0Q-2 -2 0 -15Z" fill="#fff6bf" stroke="#ffffff" stroke-width="3"/>'
const sheet = rows
  .map(([label, name, top, light, deep, ink], i) => {
    const path = icons[name].replaceAll('fill="currentColor"', '')
    const y = i === 0 ? 13 : 6
    const glyph = '<g transform="translate(10 ' + y + ') scale(.27) rotate(-12 256 256)">' + path + '</g>'
    const chars = Array.from(
      label,
      (_, j) =>
        '<path fill-rule="evenodd" transform="translate(' + j * 86 + ' 0)" d="' + (i ? S : A) + '"/>',
    ).join('')
    const letters =
      '<g transform="translate(140 29) skewX(-12) scale(' +
      (i === 3 ? 0.935 : 1.07) +
      ' 1.03)">' +
      chars +
      '</g>'
    const layer = (dy, fill, stroke, w, iw) =>
      '<g transform="translate(0 ' +
      dy +
      ')" stroke="' +
      stroke +
      '" fill="' +
      fill +
      '" stroke-linejoin="round"><g stroke-width="' +
      iw +
      '">' +
      glyph +
      '</g><g stroke-width="' +
      w +
      '">' +
      letters +
      '</g></g>'
    const shine = 'url(#r' + i + ')'
    return `<g transform="translate(${i * 400} 0)">
  <defs><linearGradient id="r${i}" x1="0" y1="0" x2="0.12" y2="1">
  <stop stop-color="${top}"/><stop offset=".46" stop-color="${light}"/><stop offset=".48" stop-color="${deep}"/><stop offset=".95" stop-color="${light}"/></linearGradient></defs>
  ${layer(9, 'white', 'white', 20, 34)}
  ${layer(0, 'white', 'white', 20, 34)}
  ${layer(8, ink, ink, 10, 19)}
  ${layer(0, ink, ink, 10, 19)}
  ${layer(-1, 'white', 'white', 2, 0)}
  ${layer(2, shine, 'none', 0, 0)}
  ${spark(136, 26, 0.88)}
  ${i > 1 ? spark(110, 136, 0.58) : ''}
  ${i === 3 ? spark(367, 115, 0.87) : ''}
  </g>`
  })
  .join('')
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="170" viewBox="0 0 1600 170">' +
  sheet +
  '</svg>'
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile('public/ranks.png')
