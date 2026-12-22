'use client'
import { useEffect, useState } from 'react'
import { Download, ExternalLink, File as FileIcon, FileSpreadsheet, FileText, Image as ImageIcon, Music, Paperclip, Video, X } from 'lucide-react'
import { attach, detach, download, fileKind, formatSize, signedUrl, useSignedUrl, type Owner } from '@/lib/files'
import type { Attachment, FileInfo } from '@/lib/types'
import { Dialog, FileButton, useCanEdit, useFileDrop } from './ui'
import { useMe } from './session'

const ICONS = { image: ImageIcon, video: Video, audio: Music, pdf: FileText, word: FileText, excel: FileSpreadsheet, text: FileText, other: FileIcon }

export function KindIcon({ file, size = 18 }: { file: Pick<FileInfo, 'name' | 'mime'>; size?: number }) {
  const Icon = ICONS[fileKind(file)]
  return <Icon size={size} strokeWidth={1.5} aria-hidden />
}

export function Thumb({ file, controls = false }: { file: FileInfo; controls?: boolean }) {
  const kind = fileKind(file)
  const { url } = useSignedUrl(kind === 'image' || kind === 'video' ? file.path : null)
  if (kind === 'image') return url ? <img src={url} alt={file.name} loading="lazy" /> : <span className="thumb-wait" />
  if (kind === 'video') return url ? <video src={controls ? url : `${url}#t=0.1`} controls={controls} muted={!controls} preload="metadata" playsInline /> : <span className="thumb-wait" />
  return <span className="thumb-file"><KindIcon file={file} size={26} /></span>
}

type Rendered = { html?: string; text?: string; sheets?: { name: string; rows: string[][] }[]; note?: string }
const MAX_ROWS = 500

async function render(file: FileInfo): Promise<Rendered> {
  const ext = file.name.split('.').pop()?.toLowerCase()
  const kind = fileKind(file)
  const readable = kind === 'text' || ext === 'docx' || ext === 'xlsx' || ext === 'csv'
  if (!readable) return { note: 'Este formato no se puede ver aquí. Descárgalo para abrirlo.' }
  const url = await signedUrl(file.path)
  const res = url ? await fetch(url) : null
  if (!res?.ok) return { note: 'No se ha podido abrir el archivo.' }
  if (ext === 'docx') {
    const mammoth = await import('mammoth')
    return { html: (await mammoth.convertToHtml({ arrayBuffer: await res.arrayBuffer() })).value }
  }
  if (ext === 'xlsx') {
    const { default: readXlsx } = await import('read-excel-file/browser')
    const book = await readXlsx(await res.blob())
    return {
      sheets: book.map((s) => ({
        name: s.sheet,
        rows: s.data.slice(0, MAX_ROWS).map((r) => r.map((c) => c === null ? '' : c instanceof Date ? c.toLocaleDateString('es-ES', { timeZone: 'UTC' }) : typeof c === 'number' ? c.toLocaleString('es-ES') : String(c))),
      })),
    }
  }
  return { text: (await res.text()).slice(0, 200_000) }
}

/** Vista previa. El contenido de Word va en un marco aislado, sin permiso para ejecutar nada. */
export function Preview({ file }: { file: FileInfo }) {
  const kind = fileKind(file)
  const direct = kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'pdf'
  const { url, failed } = useSignedUrl(direct ? file.path : null)
  const [content, setContent] = useState<Rendered | null>(null)
  const [sheet, setSheet] = useState(0)
  useEffect(() => {
    if (direct) return
    let alive = true
    setContent(null); setSheet(0)
    render(file).catch(() => ({ note: 'No se ha podido abrir el archivo. Prueba a descargarlo.' })).then((c) => { if (alive) setContent(c) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.path, direct])

  if (failed) return <p className="preview-note">No se ha podido abrir el archivo.</p>
  if (direct && !url) return <p className="preview-note">Cargando…</p>
  if (kind === 'image') return <div className="preview"><img src={url!} alt={file.name} /></div>
  if (kind === 'video') return <div className="preview"><video src={url!} controls playsInline /></div>
  if (kind === 'audio') return <div className="preview"><audio src={url!} controls /></div>
  if (kind === 'pdf') return <iframe className="preview-frame" src={url!} title={file.name} />
  if (!content) return <p className="preview-note">Cargando…</p>
  if (content.html !== undefined) {
    const css = 'body{font:15px/1.6 system-ui,sans-serif;color:#311A16;margin:28px;overflow-wrap:anywhere}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}'
    return <iframe className="preview-frame" sandbox="" title={file.name} srcDoc={`<!doctype html><meta charset="utf-8"><style>${css}</style>${content.html}`} />
  }
  if (content.sheets) {
    const current = content.sheets[sheet]
    return (
      <div className="preview-sheet">
        {content.sheets.length > 1 && (
          <div className="sheet-tabs">{content.sheets.map((s, i) => <button key={s.name} aria-pressed={i === sheet} onClick={() => setSheet(i)}>{s.name}</button>)}</div>
        )}
        <div className="sheet-scroll"><table><tbody>
          {current?.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}
        </tbody></table></div>
        {current?.rows.length === MAX_ROWS && <p className="muted small-text">Se muestran las primeras {MAX_ROWS} filas.</p>}
      </div>
    )
  }
  if (content.text !== undefined) return <pre className="preview-text">{content.text}</pre>
  return <p className="preview-note">{content.note}</p>
}

export function FileActions({ file }: { file: FileInfo }) {
  return (
    <div className="row">
      <button className="btn" onClick={() => void download(file)}><Download size={15} /> Descargar</button>
      {(fileKind(file) === 'pdf' || fileKind(file) === 'image') && <OpenTab file={file} />}
    </div>
  )
}
function OpenTab({ file }: { file: FileInfo }) {
  const { url } = useSignedUrl(file.path)
  return url ? <a className="btn" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} /> Abrir aparte</a> : null
}

/** Archivos elegidos antes de crear: se ven al momento y se suben al guardar. */
export function PickFiles({ files, onChange, disabled }: { files: File[]; onChange: (files: File[]) => void; disabled: boolean }) {
  return (
    <div>
      {files.length > 0 && (
        <div className="gallery">
          {files.map((f, i) => (
            <figure key={i}>
              <LocalThumb file={f} />
              <button type="button" className="icon-btn float" aria-label={`Quitar ${f.name}`} disabled={disabled} onClick={() => onChange(files.filter((x) => x !== f))}><X size={14} /></button>
            </figure>
          ))}
        </div>
      )}
      {!disabled && <FileButton className="dropzone" onFiles={(list) => onChange([...files, ...list])}><ImageIcon size={16} /> Añadir imágenes o archivos</FileButton>}
    </div>
  )
}
function LocalThumb({ file }: { file: File }) {
  const [url, setUrl] = useState<string>()
  const image = fileKind({ name: file.name, mime: file.type }) === 'image'
  useEffect(() => {
    if (!image) return
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file, image])
  if (image) return url ? <img src={url} alt={file.name} /> : <span className="thumb-wait" />
  return <span className="thumb-file"><KindIcon file={{ name: file.name, mime: file.type }} size={26} /><small>{file.name}</small></span>
}

/** Archivos de una tarea o de una idea, con arrastrar y soltar. */
export function Attachments({ owner, files, gallery = false }: { owner: Owner; files: Attachment[]; gallery?: boolean }) {
  const me = useMe()
  const canEdit = useCanEdit()
  const [busy, setBusy] = useState(0)
  const [open, setOpen] = useState<Attachment | null>(null)
  const add = async (list: File[]) => {
    setBusy((n) => n + list.length)
    await attach(owner, list, me.id)
    setBusy((n) => n - list.length)
  }
  const drop = useFileDrop(add, canEdit)
  const visual = (f: Attachment) => gallery && (fileKind(f) === 'image' || fileKind(f) === 'video')
  return (
    <section className={`block drop ${drop.over ? 'over' : ''}`} {...drop.props}>
      <h3>Archivos</h3>
      {files.some(visual) && (
        <div className="gallery">
          {files.filter(visual).map((f) => (
            <figure key={f.id}>
              <button onClick={() => setOpen(f)} aria-label={`Ver ${f.name}`}><Thumb file={f} /></button>
              {canEdit && <button className="icon-btn float" aria-label={`Eliminar ${f.name}`} onClick={() => void detach(f)}><X size={14} /></button>}
            </figure>
          ))}
        </div>
      )}
      <ul className="files">
        {files.filter((f) => !visual(f)).map((f) => (
          <li key={f.id}>
            <button className="file" onClick={() => setOpen(f)}><KindIcon file={f} /><span>{f.name}</span><small>{formatSize(f.size)}</small></button>
            {canEdit && <button className="icon-btn" aria-label={`Eliminar ${f.name}`} onClick={() => void detach(f)}><X size={14} /></button>}
          </li>
        ))}
      </ul>
      {busy > 0 && <p className="muted small-text" role="status">Subiendo {busy === 1 ? '1 archivo' : `${busy} archivos`}…</p>}
      {canEdit && <FileButton className="dropzone" onFiles={add}><Paperclip size={16} /> Arrastra archivos o pulsa para elegir</FileButton>}
      {open && (
        <Dialog type="modal" title={open.name} onClose={() => setOpen(null)}>
          <Preview file={open} /><FileActions file={open} />
        </Dialog>
      )}
    </section>
  )
}
