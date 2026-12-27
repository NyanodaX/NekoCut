import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CircleHelp,
  Volume2,
  VolumeX,
  Upload,
  ScanSearch,
  ImagePlus,
  SquareDashedMousePointer,
  SlidersHorizontal,
  X,
  ShieldCheck,
  Check,
} from 'lucide-react'
import { useProject, type Project } from './useProject.ts'
import cover from '../assets/cover.json'
import { Rank } from './Score.tsx'
import { Results } from './Results.tsx'
import { connect, sound, play } from './platform.ts'
import './style.css'
import './studio.css'

function Header({ home, reset }: { home: boolean; reset: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [enabled, setEnabled] = useState(true)
  const toggle = () => {
    sound(!enabled)
    setEnabled(!enabled)
  }
  return (
    <>
      <header>
        <div className="brand">
          {home ? (
            <b>
              <img src="./mark.svg" alt="" />
              NekoCut
            </b>
          ) : (
            <button onClick={reset} title="返回首页" aria-label="返回首页">
              <b>
                <img src="./mark.svg" alt="" />
                NekoCut
              </b>
              <span>哈基软软</span>
            </button>
          )}
        </div>
        <nav aria-label="工具">
          <button
            title={enabled ? '关闭音效' : '开启音效'}
            aria-label="音效"
            aria-pressed={enabled}
            onClick={toggle}
          >
            {enabled ? <Volume2 /> : <VolumeX />}
          </button>
          <button aria-label="使用说明" onClick={() => dialog.current?.showModal()}>
            <CircleHelp />
            使用说明
          </button>
        </nav>
      </header>
      <dialog
        ref={dialog}
        aria-labelledby="help-title"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <div className="help">
          <div className="editor-head">
            <h2 id="help-title">使用说明</h2>
            <button aria-label="关闭使用说明" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <h3>选一张照片</h3>
          <p>
            支持 JPEG、PNG 或静态 WebP，限 20 MiB 和 1200 万像素。每次处理一张，换图会清空之前的结果。
          </p>
          <h3>找到小猫头</h3>
          <p>
            {__HAS_YOLO__
              ? 'YOLO11n 在本机识别猫头，会放大局部、旋转和镜像复查。'
              : '当前使用 OpenCV 正面猫脸检测，未配置 YOLO11n 猫头模型。'}
            侧脸、遮挡和远处的小猫容易漏检，也可能框错。没找到时会自动精细查找一次。多猫照片可以再点「精细查找」，一次最多保留
            20 张。
          </p>
          <h3>软萌评分</h3>
          <div className="tiers">
            {['A', 'S', 'SS', 'SSS'].map((grade, i) => (
              <div key={grade}>
                <Rank grade={grade} />
                <small>{['85–89 分', '90–93 分', '94–96 分', '97–100 分'][i]}</small>
              </div>
            ))}
          </div>
          <p>
            每只认出的小猫都有 85 分保底，四项分数都在 85 到 100
            分之间。根据脸型比例、毛发纹理、曝光和照片细节打分，取平均后四舍五入。手动新增的头像只做裁剪。
          </p>
          <p>
            称号由绒感、毛色和脸型组成，看不清毛色时会用「猫猫」。品种只比较 12
            种猫的外观，光线、姿势和遮挡都会影响判断，不能证明血统。
          </p>
          <h3>调整和保存</h3>
          <p>
            用「手动框选」补充结果。拖动方框和四角，或用方向键移动、加减键缩放，按住 Shift 每次调整 10
            像素。边距只影响未手调的自动结果。
          </p>
          <p>
            头像保留照片背景，越界补暖白色。实际边长不超过 128 或 64
            像素。点击下载或保存到相册，也可长按小图。
          </p>
          <small>
            原图仅在本机处理。只有主动保存时才会把成品交给浏览器或 B 站相册接口。音效来自 Kenney Interface
            Sounds（CC0）。等级图标由 Delapouite 和 Lorc 创作，来自 Game-icons.net（CC BY
            3.0），已改色并组合字标。
          </small>
          <small className="source-info">
            首页与海报使用 {cover.author} 的《{cover.title}》。照片经缩放、转码、裁切和排版，改编版沿用{' '}
            {cover.license}。
            <br />
            <span>{cover.source}</span>
            <br />
            <span>{cover.licenseURL}</span>
          </small>
          <small className="source-info">
            开源许可 AGPL-3.0　·　完整源码及模型
            <br />
            <span>https://github.com/NyanodaX/NekoCut</span>
          </small>
        </div>
      </dialog>
    </>
  )
}
function Workspace({ p }: { p: Project }) {
  const file = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false),
    [warning, setWarning] = useState('')
  const choose = () => {
    play(0)
    file.current?.click()
  }
  const photo = p.photo
  function accept(list: FileList | null) {
    if (!list?.length) return
    if (list.length > 1) {
      setWarning('每次只能选一张照片，请重新选择。')
      return
    }
    setWarning('')
    play(1)
    void p.open(list[0])
  }
  useEffect(() => {
    const block = (e: DragEvent) => e.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])
  return (
    <section aria-label="照片工作区">
      <input
        hidden
        type="file"
        accept="image/jpeg,image/png,image/webp"
        ref={file}
        onChange={(e) => {
          accept(e.target.files)
          e.target.value = ''
        }}
      />
      <div
        className={'workspace ' + (over ? 'over ' : '') + (photo ? 'loaded' : 'blank')}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
            setOver(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          accept(e.dataTransfer.files)
        }}
      >
        {!photo ? (
          <button className="drop" onClick={choose} aria-label="选择照片">
            <img className="photo-cover" src="./cover.webp" alt="" draggable={false} />
            <span className="cover-title">
              <strong>哈基软软</strong>
              <span>你家猫是糯米团子，还是刚出炉的面包？</span>
            </span>
            <span className="select-area">
              <span className="lens choose">
                <Upload />
                {over ? '松开放入照片' : '选择照片'}
              </span>
              <small>
                <span className="desktop-drag">或拖入照片　</span>JPEG、PNG、WebP　最大 20 MiB
              </small>
            </span>
          </button>
        ) : (
          <div
            className="original"
            style={{
              width: 'min(100%, ' + (photo.w / photo.h) * 416 + 'px)',
              aspectRatio: photo.w + '/' + photo.h,
            }}
          >
            <img src={photo.url} alt="选中的原图" />
            {p.entries.map((e) => {
              const { x1, y1, x2, y2 } =
                e.box && !e.adjusted
                  ? e.box
                  : {
                      x1: Math.max(0, e.crop.x),
                      x2: Math.min(photo.w, e.crop.x + e.crop.s),
                      y1: Math.max(0, e.crop.y),
                      y2: Math.min(photo.h, e.crop.y + e.crop.s),
                    }
              return (
                <span
                  key={e.id}
                  className="outline"
                  style={{
                    left: (x1 * 100) / photo.w + '%',
                    top: (y1 * 100) / photo.h + '%',
                    width: ((x2 - x1) * 100) / photo.w + '%',
                    height: ((y2 - y1) * 100) / photo.h + '%',
                  }}
                >
                  {p.entries.length > 1 && (
                    <b className={y1 / photo.h > 0.18 ? 'above' : ''}>{e.index}</b>
                  )}
                </span>
              )
            })}
          </div>
        )}
      </div>
      {warning && (
        <div className="feedback error" role="alert">
          {warning}
        </div>
      )}
      {photo && (
        <div className="aux">
          <button onClick={choose}>
            <ImagePlus />
            更换照片
          </button>
          <button disabled={!!p.status || !!p.draft || p.entries.length >= 20} onClick={p.search}>
            <ScanSearch />
            精细查找
          </button>
          <button disabled={p.entries.length >= 20} onClick={(ev) => p.edit(ev.currentTarget)}>
            <SquareDashedMousePointer />
            手动框选
          </button>
        </div>
      )}
    </section>
  )
}
function Studio({ reset }: { reset: () => void }) {
  const p = useProject()
  const [details, show] = useState(false),
    [solid, setSolid] = useState(false),
    [still, setStill] = useState(false),
    [album, setAlbum] = useState(false)
  useEffect(() => connect(() => setAlbum(true)), [])
  return (
    <div
      className={
        'shell' + (!p.photo ? ' home' : ' active') + (solid ? ' solid' : '') + (still ? ' still' : '')
      }
    >
      <Header home={!p.photo} reset={reset} />
      <main>
        <h1 className="sr">哈基软软 NekoCut</h1>
        <div className="desk">
          <Workspace p={p} />
          {p.photo && (
            <section className="controls" aria-label="输出设置">
              <div className="options">
                <div className="caption">
                  <h2>头像尺寸</h2>
                  <small>按原图细节生成，默认不放大</small>
                </div>
                <div className="glass sizes" role="group" aria-label="输出大小">
                  {([128, 64] as const).map((s) => (
                    <button
                      key={s}
                      disabled={!!p.draft}
                      aria-pressed={p.cap === s}
                      onClick={() => {
                        if (s !== p.cap) {
                          play(0)
                          p.change(s, p.margin)
                        }
                      }}
                    >
                      {s === p.cap && <Check />}
                      {s === 128 ? '小图 · ≤128 px' : '更小 · ≤64 px'}
                    </button>
                  ))}
                </div>
                <button
                  className="settings"
                  aria-expanded={details}
                  aria-controls="preferences"
                  onClick={() => show(!details)}
                >
                  <SlidersHorizontal />
                  更多设置
                </button>
              </div>
              <div id="preferences" className="preferences" hidden={!details}>
                <label>
                  自动边距{' '}
                  <input
                    disabled={!!p.draft}
                    type="range"
                    min="0"
                    max="40"
                    value={Math.round(p.margin * 100)}
                    onChange={(e) => p.change(p.cap, +e.target.value / 100)}
                  />
                  <output>{Math.round(p.margin * 100)}%</output>
                </label>
                <label>
                  <input type="checkbox" checked={solid} onChange={(e) => setSolid(e.target.checked)} />
                  减少透明效果
                </label>
                <label>
                  <input type="checkbox" checked={still} onChange={(e) => setStill(e.target.checked)} />
                  减少动态效果
                </label>
                <small>
                  {__HAS_YOLO__
                    ? 'YOLO11n 在本机识别猫头，会放大局部、旋转和镜像复查。'
                    : '已启用 OpenCV 正面猫脸检测。YOLO11n 猫头模型尚未配置，侧脸或遮挡可手动框选。'}
                  自动边距不改变手动裁剪。
                </small>
              </div>
            </section>
          )}
        </div>
        {(p.photo || p.status || p.error) && <Results p={p} album={album} />}
      </main>
      <footer>
        <ShieldCheck />
        照片仅在当前浏览器处理
      </footer>
    </div>
  )
}
function App() {
  const [version, update] = useState(0)
  return <Studio key={version} reset={() => update((v) => v + 1)} />
}
createRoot(document.getElementById('root')!).render(<App />)
