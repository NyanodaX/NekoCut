import { useState } from 'react'
import { IdCard } from 'lucide-react'
import { comment, axes, type Profile } from './profile.ts'
import type { Photo } from './images.ts'
import type { Entry } from './useProject.ts'
import { saveToAlbum, play } from './platform.ts'

const rankSheet = './ranks.png'
const rankIndex = (grade: string) => ['A', 'S', 'SS', 'SSS'].indexOf(grade)
export function Rank({ grade }: { grade: string }) {
  return (
    <b
      className="rank-medal"
      style={{
        backgroundImage: 'url("' + rankSheet + '")',
        backgroundPosition: (rankIndex(grade) * 100) / 3 + '% 50%',
      }}
    >
      <span className="sr">{grade} 级</span>
    </b>
  )
}
const colors = ['#8365f3', '#ed73aa', '#ff9a65', '#6791f5']
export const breedLine = (p: Profile) => (p.breed ? '外观像' + p.breed : '品种未确定')
export function Scores({ p }: { p: Profile }) {
  return (
    <div className="metrics" aria-label="软萌评分">
      <div className="overall">
        <strong>{p.score}</strong>
        <span>软萌分</span>
      </div>
      <dl>
        {axes.map((label, i) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <span aria-hidden="true">
                <i style={{ width: p.values[i] + '%', backgroundColor: colors[i] }} />
              </span>
              {p.values[i]}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

async function scoreImage(photo: Photo, item: Entry, p: Profile) {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 1280
  const g = canvas.getContext('2d')
  if (!g) throw Error('canvas')
  const ink = '#28233f',
    secondary = '#635d79',
    accent = '#6744d6'
  const badge = new Image()
  badge.src = rankSheet
  const logo = new Image()
  logo.src = './mark.svg'
  await Promise.all([badge.decode(), logo.decode()])
  const text = (
    v: string,
    x: number,
    y: number,
    size: number,
    weight = 500,
    color = ink,
    align: CanvasTextAlign = 'left',
  ) => {
    g.fillStyle = color
    g.textAlign = align
    g.font = weight + ' ' + size + 'px "Segoe UI", "PingFang SC","Microsoft YaHei",sans-serif'
    g.fillText(v, x, y)
  }
  const bg = g.createLinearGradient(0, 0, 790, 1280)
  bg.addColorStop(0, '#ede8ff')
  bg.addColorStop(0.5, '#fffbff')
  bg.addColorStop(1, '#fff1f6')
  g.fillStyle = bg
  g.fillRect(0, 0, 960, 1280)
  g.drawImage(logo, 62, 38, 60, 60)
  text('NekoCut', 138, 85, 44, 800, ink)
  text('哈基软软', 898, 85, 32, 650, ink, 'right')
  const { x, y, s } = item.crop
  const l = Math.max(0, x),
    t = Math.max(0, y),
    w = Math.min(photo.w, x + s) - l,
    h = Math.min(photo.h, y + s) - t
  const k = 676 / s
  g.save()
  g.beginPath()
  if (g.roundRect) g.roundRect(142, 128, 676, 676, 48)
  else g.rect(142, 128, 676, 676)
  g.clip()
  g.fillStyle = '#f7f6f3'
  g.fillRect(142, 128, 676, 676)
  g.imageSmoothingQuality = 'high'
  g.drawImage(photo.img, l, t, w, h, 142 + (l - x) * k, 128 + (t - y) * k, w * k, h * k)
  g.restore()
  g.drawImage(badge, rankIndex(p.grade) * 400, 0, 400, 170, 54, 820, 244, 104)
  text(p.title, 898, 899, 62, 700, ink, 'right')
  text(breedLine(p), 898, 967, 30, 500, secondary, 'right')
  text('软萌分  ' + p.score + ' / 100', 62, 967, 32, 700, accent)
  for (let i = 0; i < 4; i++) {
    const x = 62 + i * 217
    text(axes[i], x, 1056, 30, 500, secondary)
    text(String(p.values[i]), x, 1125, 56, 700)
    g.fillStyle = '#e7e4f2'
    g.fillRect(x, 1158, 178, 10)
    g.fillStyle = colors[i]
    g.fillRect(x, 1158, p.values[i] * 1.78, 10)
  }
  text(comment(p), 62, 1218, 28, 650, accent)
  text('趣味评分 · 品种按外观估计', 898, 1218, 21, 400, secondary, 'right')
  text(
    'Game-icons.net  /  ' + (p.grade === 'A' ? 'Delapouite' : 'Lorc') + '  ·  CC BY 3.0  /  改色与排版',
    62,
    1254,
    19,
    400,
    secondary,
  )
  return new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(Error('PNG'))), 'image/png'),
  )
}
export function CardSave({
  photo,
  item,
  p,
  album,
}: {
  photo: Photo
  item: Entry
  p: Profile
  album: boolean
}) {
  const [msg, show] = useState('')
  const [busy, set] = useState(false)
  async function save() {
    set(true)
    show('')
    try {
      const blob = await scoreImage(photo, item, p)
      if (album) {
        await saveToAlbum(blob)
        show('评分卡已保存')
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = 'NekoCut-' + item.index + '-' + p.grade + '-' + p.title + '.png'
        document.body.append(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      }
      play(1)
    } catch {
      show('评分卡保存失败，请重试。')
    } finally {
      set(false)
    }
  }
  return (
    <>
      <button className="card-save" disabled={busy} onClick={save}>
        <IdCard />
        保存评分卡
      </button>
      {msg && <small role="status">{msg}</small>}
    </>
  )
}
