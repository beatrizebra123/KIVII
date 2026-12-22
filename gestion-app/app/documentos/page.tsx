'use client'
import { useState } from 'react'
import { ChevronRight, Folder as FolderIcon, FolderPlus, Lock, Search, Settings2, Trash2, Upload } from 'lucide-react'
import { insert, remove, rows, update, useTable } from '@/lib/store'
import { formatSize, removeFiles, upload } from '@/lib/files'
import { DOC_CATEGORY, type Doc, type DocCategory, type Folder } from '@/lib/types'
import { fmt } from '@/lib/dates'
import { AccessPicker, AutoText, Dialog, Empty, Field, FileButton, Select, useCanEdit, useFileDrop, useName, useOpen } from '@/components/ui'
import { FileActions, KindIcon, Preview } from '@/components/files'
import { useMe } from '@/components/session'
import { confirmar } from '@/components/feedback'

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'es', { numeric: true })
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Ruta desde la raíz hasta la carpeta. */
function trail(folders: Folder[], id: string | null): Folder[] {
  const path: Folder[] = []
  for (let f = folders.find((x) => x.id === id); f && !path.includes(f); f = folders.find((x) => x.id === f!.parent_id)) path.unshift(f)
  return path
}

function FolderSelect({ value, onChange, disabled, exclude }: { value: string | null; onChange: (v: string | null) => void; disabled?: boolean; exclude?: string }) {
  const folders = useTable('folders')
  const options = folders
    .map((f) => ({ id: f.id, path: trail(folders, f.id) }))
    .filter((o) => !exclude || !o.path.some((f) => f.id === exclude))
    .map((o): [string, string] => [o.id, o.path.map((f) => f.name).join(' / ')])
    .sort((a, b) => a[1].localeCompare(b[1], 'es'))
  return <Select value={value ?? ''} disabled={disabled} onChange={(v) => onChange(v || null)} options={[['', 'Documentos (inicio)'], ...options]} />
}

export default function Documents() {
  const me = useMe()
  const canEdit = useCanEdit()
  const folders = useTable('folders')
  const docs = useTable('documents')
  const name = useName()
  const [folderId, setFolderId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'' | DocCategory>('')
  const [files, setFiles] = useState<File[] | null>(null)
  const [naming, setNaming] = useState(false)
  const [settings, setSettings] = useState<string | null>(null)
  const [open, setOpen] = useOpen()

  // Si la carpeta desaparece o se pierde el acceso, se vuelve al inicio.
  const here = folders.some((f) => f.id === folderId) ? folderId : null
  const searching = !!query.trim() || !!category
  const q = plain(query.trim())
  const shownFolders = folders.filter((f) => (searching ? !!q && !category && plain(f.name).includes(q) : f.parent_id === here)).sort(byName)
  const shownDocs = docs
    .filter((d) => (searching ? plain(d.name).includes(q) && (!category || d.category === category) : d.folder_id === here))
    .sort(byName)
  const current = docs.find((d) => d.id === open)
  const folder = folders.find((f) => f.id === settings)
  const drop = useFileDrop(setFiles, canEdit)
  const go = (id: string | null) => { setFolderId(id); setQuery(''); setCategory('') }

  return (
    <div className={`page-drop ${drop.over ? 'over' : ''}`} {...drop.props}>
      <header className="page-head"><h1>Documentos</h1>
        {canEdit && (
          <div className="row">
            <button className="btn" onClick={() => setNaming(true)}><FolderPlus size={16} /> Nueva carpeta</button>
            <FileButton className="btn primary" onFiles={setFiles}><Upload size={16} /> Subir</FileButton>
          </div>
        )}
      </header>
      <div className="filters">
        <div className="search"><Search size={16} /><input type="search" placeholder="Buscar archivos" aria-label="Buscar archivos" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <Select label="Categoría" value={category} onChange={setCategory} options={[['', 'Todas las categorías'], ...(Object.entries(DOC_CATEGORY) as [DocCategory, string][])]} />
      </div>
      {!searching && here && (
        <nav className="crumbs" aria-label="Ruta">
          <button onClick={() => go(null)}>Documentos</button>
          {trail(folders, here).map((f) => <span key={f.id}><ChevronRight size={14} /><button aria-current={f.id === here ? 'location' : undefined} onClick={() => go(f.id)}>{f.name}</button></span>)}
        </nav>
      )}
      {shownFolders.length > 0 && (
        <ul className="folders">
          {shownFolders.map((f) => (
            <li key={f.id}>
              <button className="folder" onClick={() => go(f.id)}><FolderIcon size={19} strokeWidth={1.5} /><span>{f.name}</span>{f.restricted && <Lock size={13} aria-label="Acceso restringido" />}</button>
              {canEdit && <button className="icon-btn" aria-label={`Ajustes de ${f.name}`} onClick={() => setSettings(f.id)}><Settings2 size={15} /></button>}
            </li>
          ))}
        </ul>
      )}
      {shownDocs.length > 0 && (
        <ul className="docs">
          {shownDocs.map((d) => (
            <li key={d.id}>
              <button className="doc" onClick={() => setOpen(d.id)}>
                <KindIcon file={d} size={20} />
                <span className="doc-name">{d.name}{d.restricted && <Lock size={13} aria-label="Acceso restringido" />}
                  {searching && d.folder_id && <small>{trail(folders, d.folder_id).map((f) => f.name).join(' / ')}</small>}
                </span>
                <span className="doc-cat">{DOC_CATEGORY[d.category]}</span>
                <span className="doc-size">{formatSize(d.size)}</span>
                <span className="doc-date">{fmt(d.created_at, 'd MMM yyyy')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!shownDocs.length && !shownFolders.length && <Empty>{searching ? 'No hay resultados.' : 'Arrastra aquí tus archivos o pulsa Subir.'}</Empty>}
      {current && <DocDrawer key={current.id} doc={current} owner={name(current.created_by)} onClose={() => setOpen(null)} />}
      {files && <UploadDialog files={files} folderId={here} preset={category || 'general'} onClose={() => setFiles(null)} />}
      {naming && <NewFolder parent={here} me={me.id} onClose={() => setNaming(false)} />}
      {folder && <FolderSettings key={folder.id} folder={folder} onClose={() => setSettings(null)} />}
    </div>
  )
}

function UploadDialog({ files, folderId, preset, onClose }: { files: File[]; folderId: string | null; preset: DocCategory; onClose: () => void }) {
  const me = useMe()
  const [category, setCategory] = useState<DocCategory>(preset)
  const [folder, setFolder] = useState(folderId)
  // Lo legal empieza siempre restringido; se puede abrir a todo el equipo a mano.
  const [restricted, setRestricted] = useState(preset === 'legal')
  const [people, setPeople] = useState<string[]>([])
  const [left, setLeft] = useState(0)
  const send = async () => {
    setLeft(files.length)
    await Promise.all(files.map(async (file) => {
      const info = await upload('documentos', file)
      if (info) {
        const id = crypto.randomUUID()
        const saved = await insert('documents', { id, ...info, folder_id: folder, category, restricted, created_by: me.id, created_at: new Date().toISOString() })
        if (!saved) await removeFiles([info.path])
        else if (restricted) await Promise.all(people.map((user_id) => insert('document_access', { document_id: id, user_id })))
      }
      setLeft((n) => n - 1)
    }))
    onClose()
  }
  return (
    <Dialog type="modal" title={files.length === 1 ? 'Subir documento' : `Subir ${files.length} documentos`} onClose={() => { if (!left) onClose() }}>
      <ul className="upload-list">{files.map((f, i) => <li key={i}><span>{f.name}</span><small>{formatSize(f.size)}</small></li>)}</ul>
      <div className="fields">
        <Field label="Categoría"><Select value={category} options={DOC_CATEGORY} onChange={(c) => { setCategory(c); if (c === 'legal') setRestricted(true) }} /></Field>
        <Field label="Carpeta"><FolderSelect value={folder} onChange={setFolder} /></Field>
      </div>
      <AccessPicker restricted={restricted} people={people} owner={me.id} onRestricted={setRestricted}
        onToggle={(id, on) => setPeople((p) => (on ? [...p, id] : p.filter((x) => x !== id)))} />
      <div className="actions"><button className="btn primary" disabled={left > 0} onClick={() => void send()}>{left ? `Subiendo, quedan ${left}…` : 'Subir'}</button></div>
    </Dialog>
  )
}

function NewFolder({ parent, me, onClose }: { parent: string | null; me: string; onClose: () => void }) {
  const [name, setName] = useState('')
  const [restricted, setRestricted] = useState(false)
  const [people, setPeople] = useState<string[]>([])
  const create = async () => {
    if (!name.trim()) return
    const id = crypto.randomUUID()
    onClose()
    if (await insert('folders', { id, parent_id: parent, name: name.trim(), restricted, created_by: me, created_at: new Date().toISOString() }) && restricted) {
      for (const user_id of people) void insert('folder_access', { folder_id: id, user_id })
    }
  }
  return (
    <Dialog type="modal" title="Nueva carpeta" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <Field label="Nombre"><input autoFocus required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <AccessPicker restricted={restricted} people={people} owner={me} onRestricted={setRestricted}
          onToggle={(id, on) => setPeople((p) => (on ? [...p, id] : p.filter((x) => x !== id)))} />
        <div className="actions"><button className="btn primary">Crear carpeta</button></div>
      </form>
    </Dialog>
  )
}

function FolderSettings({ folder, onClose }: { folder: Folder; onClose: () => void }) {
  const me = useMe()
  const access = useTable('folder_access').filter((a) => a.folder_id === folder.id)
  const set = (patch: Partial<Folder>) => void update('folders', folder.id, patch)
  const manages = me.role === 'admin' || folder.created_by === me.id
  const del = async () => {
    const full = rows('folders').some((f) => f.parent_id === folder.id) || rows('documents').some((d) => d.folder_id === folder.id)
    if (full) { await confirmar('La carpeta no está vacía', 'Mueve o elimina antes lo que contiene.', 'Entendido'); return }
    if (await confirmar(`¿Eliminar la carpeta «${folder.name}»?`)) { onClose(); void remove('folders', { id: folder.id }) }
  }
  return (
    <Dialog type="modal" title="Ajustes de la carpeta" onClose={onClose}>
      <div className="stack">
        <Field label="Nombre"><AutoText className="boxed" value={folder.name} required maxLength={120} onSave={(v) => set({ name: v.trim() })} /></Field>
        <Field label="Dentro de"><FolderSelect value={folder.parent_id} exclude={folder.id} onChange={(parent_id) => set({ parent_id })} /></Field>
        <AccessPicker disabled={!manages} restricted={folder.restricted} owner={folder.created_by} people={access.map((a) => a.user_id)}
          onRestricted={(restricted) => set({ restricted })}
          onToggle={(user_id, on) => void (on ? insert('folder_access', { folder_id: folder.id, user_id }) : remove('folder_access', { folder_id: folder.id, user_id }))} />
        <div className="actions"><button className="btn quiet" onClick={() => void del()}><Trash2 size={15} /> Eliminar carpeta</button></div>
      </div>
    </Dialog>
  )
}

function DocDrawer({ doc, owner, onClose }: { doc: Doc; owner: string; onClose: () => void }) {
  const me = useMe()
  const canEdit = useCanEdit()
  const access = useTable('document_access').filter((a) => a.document_id === doc.id)
  const set = (patch: Partial<Doc>) => void update('documents', doc.id, patch)
  const manages = me.role === 'admin' || (canEdit && doc.created_by === me.id)
  const del = async () => {
    if (!(await confirmar(`¿Eliminar «${doc.name}»?`, 'Se borrará para todo el equipo y no se puede recuperar.'))) return
    if (!(await removeFiles([doc.path]))) return
    onClose()
    void remove('documents', { id: doc.id })
  }
  return (
    <Dialog title={doc.name} onClose={onClose} head={<span className="muted">{DOC_CATEGORY[doc.category]} · {formatSize(doc.size)}</span>}>
      <AutoText className="title-input" value={doc.name} required maxLength={255} readOnly={!canEdit} aria-label="Nombre" onSave={(v) => set({ name: v.trim() })} />
      <Preview file={doc} />
      <FileActions file={doc} />
      <div className="fields">
        <Field label="Categoría"><Select value={doc.category} options={DOC_CATEGORY} disabled={!canEdit} onChange={(category) => set({ category })} /></Field>
        <Field label="Carpeta"><FolderSelect value={doc.folder_id} disabled={!canEdit} onChange={(folder_id) => set({ folder_id })} /></Field>
      </div>
      <AccessPicker disabled={!manages} restricted={doc.restricted} owner={doc.created_by} people={access.map((a) => a.user_id)}
        onRestricted={(restricted) => set({ restricted })}
        onToggle={(user_id, on) => void (on ? insert('document_access', { document_id: doc.id, user_id }) : remove('document_access', { document_id: doc.id, user_id }))} />
      <footer className="dialog-foot">
        <span className="muted small-text">Subido por {owner} el {fmt(doc.created_at, "d 'de' MMMM 'de' yyyy")}</span>
        {canEdit && <button className="btn quiet" onClick={() => void del()}><Trash2 size={15} /> Eliminar</button>}
      </footer>
    </Dialog>
  )
}
