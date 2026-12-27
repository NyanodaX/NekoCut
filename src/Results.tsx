import { comment } from './profile.ts'
import { Rank, Scores, CardSave, breedLine } from './Score.tsx'
import { useState, useLayoutEffect } from 'react'
import { Crop, Download, Trash2, LoaderCircle, ScanFace } from 'lucide-react'
import { Editor, Preview } from './Editor.tsx'
import { filename, type Output } from './images.ts'
import { saveToAlbum, play } from './platform.ts'
import type { Project } from './useProject.ts'

function Save({ album, out, n }: { album: boolean; out: Output; n: number }) {
  const [url, setURL] = useState(''),
    [state, setState] = useState('')
  useLayoutEffect(() => {
    const u = URL.createObjectURL(out.blob)
    setURL(u)
    return () => URL.revokeObjectURL(u)
  }, [out])
  const saving = state === '正在保存…'
  return (
    <>
      {album ? (
        <button
          className="primary"
          disabled={saving}
          onClick={async () => {
            setState('正在保存…')
            try {
              await saveToAlbum(out.blob)
              setState('已保存到相册')
              play(2)
            } catch {
              setState('未能保存到相册，请检查相册权限，或长按小图保存。')
            }
          }}
        >
          <Download />
          保存到相册
        </button>
      ) : (
        <a className="primary button" href={url} download={filename(n, out.r)} onClick={() => play(1)}>
          <Download />
          下载 PNG
        </a>
      )}
      {state && <small role="status">{state}</small>}
    </>
  )
}
export function Results({ p, album }: { p: Project; album: boolean }) {
  const { status, entries, photo, draft, cap } = p
  const count = entries.length,
    a = entries.filter((e) => e.box).length,
    m = count - a
  const editing =
    draft && photo ? (
      <Editor key={draft.session} draft={draft} close={p.close} photo={photo} cap={cap} />
    ) : null
  const generating = entries.some((e) => !e.output && !e.error)
  const bad = entries.some((e) => e.error)
  return (
    <section className="results" aria-labelledby="results-title">
      <div className="status" aria-live="polite">
        {p.error && (
          <div className="feedback error">
            {p.error}
            <button onClick={p.retryScan}>重试</button>
          </div>
        )}
        {status && (
          <div className="feedback">
            <LoaderCircle className="spin" />
            {status}
            {photo && <button onClick={p.cancel}>取消查找</button>}
          </div>
        )}
        {p.notice && <div className="feedback">{p.notice}</div>}
      </div>
      <div className={'result-title' + (!count ? ' empty' : '')}>
        {!count && !status && !p.notice && !draft && !p.error && <ScanFace size={27} />}
        <h2
          tabIndex={-1}
          id="results-title"
          className={!count && (status || p.notice || draft || p.error) ? 'sr' : ''}
        >
          {count
            ? generating
              ? '正在整理小头像…'
              : bad
                ? '小猫头预览'
                : entries.some((e) => e.profile)
                  ? '猫咪鉴定书'
                  : '小猫头预览'
            : '小猫头会出现在这里'}
        </h2>
        {count > 0 && (
          <span aria-live="polite">
            {a && m
              ? '自动识别 ' + a + ' 个 · 手动裁剪 ' + m + ' 个'
              : a
                ? '找到了 ' + a + ' 个小猫头'
                : '已生成 ' + m + ' 张小图'}
          </span>
        )}
      </div>
      {draft?.fresh && editing}
      {entries.map((e) => (
        <article key={e.id} aria-label={'小猫头 ' + e.index}>
          <div className="result-row">
            <div className="thumb">{e.output && <Preview out={e.output} />}</div>
            <div className="meta">
              {e.profile ? (
                <>
                  <h3 className="title-name">
                    <Rank grade={e.profile.grade} />
                    {e.profile.title}
                  </h3>
                  <p className="quip">{comment(e.profile)}</p>
                  <span>{breedLine(e.profile)}</span>
                </>
              ) : (
                <h3>小猫头 {String(e.index).padStart(2, '0')}</h3>
              )}
              <span>
                {e.box
                  ? (__HAS_YOLO__ ? 'YOLO11n · 自动识别' : '正脸检测') + (e.adjusted ? ' · 已调整' : '')
                  : '手动裁剪'}
              </span>
              {e.output ? (
                <>
                  <small>
                    预览 · 文件为 {e.output.r} × {e.output.r}
                  </small>
                  {e.output.r < cap && <small>原图细节有限，已保留较小尺寸。</small>}
                </>
              ) : e.error ? (
                <small>小图暂时没能生成，请重新试试。</small>
              ) : (
                <small>正在整理小头像…</small>
              )}
            </div>
            {e.profile && <Scores p={e.profile} />}
            <div className="operations">
              <small className="indexnum">#{String(e.index).padStart(2, '0')}</small>
              <button aria-label={'删除小猫头 ' + e.index} title="删除" onClick={() => p.remove(e)}>
                <Trash2 />
              </button>
              <button
                className="quiet"
                aria-expanded={draft?.item.id === e.id}
                onClick={(ev) => p.edit(ev.currentTarget, e)}
              >
                <Crop />
                调整裁剪
              </button>
              {photo && e.profile && e.output && (
                <CardSave key={'c' + e.revision} photo={photo} item={e} p={e.profile} album={album} />
              )}
              {e.output ? (
                <Save key={e.revision} out={e.output} n={e.index} album={album} />
              ) : (
                e.error && <button onClick={() => p.retry(e)}>重新生成</button>
              )}
            </div>
          </div>
          {!draft?.fresh && draft?.item.id === e.id && editing}
        </article>
      ))}
      {entries.some((e) => e.profile) && (
        <small className="disclaimer">评分仅供娱乐。品种按外观估计，无法据此确认血统。</small>
      )}
      {count >= 20 && <p>已达到 20 张上限，请先删除不需要的小图。</p>}
      {count > 0 && <small className="mobilehint">如果未出现保存提示，可长按小图保存。</small>}
    </section>
  )
}
