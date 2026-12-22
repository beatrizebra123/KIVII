'use client'
import { useState } from 'react'
import { ExternalLink, Link as LinkIcon, MessageSquare, Paperclip, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { insert, remove, rows, update, useTable } from '@/lib/store'
import { attach, fileKind, removeFiles } from '@/lib/files'
import { IDEA_STATUS, type Idea, type IdeaStatus } from '@/lib/types'
import { fmt } from '@/lib/dates'
import { AutoText, Dialog, Empty, Field, Person, Segmented, Select, useCanEdit, useFileDrop, useName, useOpen } from '@/components/ui'
import { CategoryManager, CategorySelect, useCategories } from '@/components/categories'
import { Attachments, Thumb } from '@/components/files'
import { Comments } from '@/components/comments'
import { useMe } from '@/components/session'
import { confirmar, toast } from '@/components/feedback'

type Filter = 'todas' | IdeaStatus
const FILTERS: [Filter, string][] = [['todas', 'Todas'], ['nueva', 'Nuevas'], ['en_revision', 'En revisión'], ['aprobada', 'Aprobadas'], ['desarrollada', 'Desarrolladas']]
const byDate = (a: { created_at: string }, b: { created_at: string }) => a.created_at.localeCompare(b.created_at)

export default function Ideas() {
  const me = useMe()
  const canEdit = useCanEdit()
  const ideas = useTable('ideas')
  const categories = useCategories('idea')
  const [filter, setFilter] = useState<Filter>('todas')
  const [category, setCategory] = useState('')
  const [managing, setManaging] = useState(false)
  const [open, setOpen] = useOpen()
  const current = ideas.find((i) => i.id === open)

  const create = (files: File[] = []) => {
    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    void insert('ideas', { id, title: '', description: '', status: 'nueva', category_id: category || null, created_by: me.id, created_at: now, updated_at: now })
    if (files.length) void attach({ idea_id: id }, files, me.id)
    setFilter('todas')
    setOpen(id)
  }
  const drop = useFileDrop(create, canEdit)
  // Una idea que se cierra vacía no deja una tarjeta en blanco.
  const close = (idea: Idea) => {
    setOpen(null)
    setTimeout(() => {
      const now = rows('ideas').find((i) => i.id === idea.id)
      const used = ['attachments', 'comments', 'idea_links'] as const
      if (now && !now.title.trim() && !now.description.trim() && now.created_by === me.id
        && !used.some((t) => rows(t).some((r) => r.idea_id === idea.id))) void remove('ideas', { id: idea.id })
    }, 50)
  }
  const shown = ideas
    .filter((i) => (filter === 'todas' || i.status === filter) && (!category || i.category_id === category))
    .sort((a, b) => byDate(b, a))

  return (
    <div className={`page-drop ${drop.over ? 'over' : ''}`} {...drop.props}>
      <header className="page-head"><h1>Ideas</h1>
        {canEdit && (
          <div className="row">
            <button className="btn" onClick={() => setManaging(true)}><SlidersHorizontal size={15} /> Categorías</button>
            <button className="btn primary" onClick={() => create()}><Plus size={16} /> Nueva idea</button>
          </div>
        )}
      </header>
      <div className="filters">
        <Segmented label="Estado" value={filter} options={FILTERS} onChange={setFilter} />
        <Select label="Categoría" value={category} onChange={setCategory} options={[['', 'Todas las categorías'], ...categories.map((c): [string, string] => [c.id, c.name])]} />
      </div>
      {!shown.length && <Empty>{ideas.length ? 'No hay ideas con estos filtros.' : 'Arrastra aquí una imagen o crea la primera idea.'}</Empty>}
      <ul className="ideas">{shown.map((i) => <IdeaCard key={i.id} idea={i} onOpen={() => setOpen(i.id)} />)}</ul>
      {current && <IdeaDrawer key={current.id} idea={current} onClose={() => close(current)} />}
      {managing && <CategoryManager kind="idea" onClose={() => setManaging(false)} />}
    </div>
  )
}

function IdeaCard({ idea, onOpen }: { idea: Idea; onOpen: () => void }) {
  const files = useTable('attachments').filter((a) => a.idea_id === idea.id).sort(byDate)
  const comments = useTable('comments').filter((c) => c.idea_id === idea.id).length
  const links = useTable('idea_links').filter((l) => l.idea_id === idea.id).length
  const category = useTable('categories').find((c) => c.id === idea.category_id)
  const cover = files.find((f) => fileKind(f) === 'image') ?? files.find((f) => fileKind(f) === 'video')
  return (
    <li>
      <button className="idea" onClick={onOpen}>
        {cover && <span className="cover"><Thumb file={cover} /></span>}
        <span className="idea-text">
          <span className="idea-tags"><span className={`tag ${idea.status}`}>{IDEA_STATUS[idea.status]}</span>{category && <span className="muted">{category.name}</span>}</span>
          <strong>{idea.title || 'Sin título'}</strong>
          {idea.description && <span className="idea-desc">{idea.description}</span>}
          <span className="task-meta">
            {comments > 0 && <span><MessageSquare size={13} /> {comments}</span>}
            {files.length > 0 && <span><Paperclip size={13} /> {files.length}</span>}
            {links > 0 && <span><LinkIcon size={13} /> {links}</span>}
            <Person id={idea.created_by} />
          </span>
        </span>
      </button>
    </li>
  )
}

function IdeaDrawer({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const canEdit = useCanEdit()
  const name = useName()
  const files = useTable('attachments').filter((a) => a.idea_id === idea.id).sort(byDate)
  const links = useTable('idea_links').filter((l) => l.idea_id === idea.id).sort(byDate)
  const [link, setLink] = useState('')
  const set = (patch: Partial<Idea>) => void update('ideas', idea.id, patch)
  const addLink = () => {
    const text = link.trim()
    if (!text) return
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
      if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) throw new Error()
      void insert('idea_links', { id: crypto.randomUUID(), idea_id: idea.id, url: url.href, created_at: new Date().toISOString() })
      setLink('')
    } catch { toast('Ese enlace no parece válido.') }
  }
  const del = async () => {
    if (!(await confirmar('¿Eliminar esta idea?', 'Se borran también sus comentarios y archivos.'))) return
    if (!(await removeFiles(rows('attachments').filter((a) => a.idea_id === idea.id).map((a) => a.path)))) return
    onClose()
    void remove('ideas', { id: idea.id })
  }
  return (
    <Dialog title={idea.title || 'Idea'} onClose={onClose} head={<span className={`tag ${idea.status}`}>{IDEA_STATUS[idea.status]}</span>}>
      <AutoText className="title-input" autoFocus={!idea.title} value={idea.title} maxLength={300} readOnly={!canEdit} placeholder="Título de la idea" aria-label="Título" onSave={(title) => set({ title })} />
      <AutoText multiline value={idea.description} readOnly={!canEdit} placeholder={canEdit ? 'Cuenta la idea' : 'Sin descripción'} aria-label="Descripción" onSave={(description) => set({ description })} />
      <div className="fields">
        <Field label="Estado"><Select value={idea.status} options={IDEA_STATUS} disabled={!canEdit} onChange={(status) => set({ status })} /></Field>
        <Field label="Categoría"><CategorySelect kind="idea" value={idea.category_id} disabled={!canEdit} onChange={(category_id) => set({ category_id })} /></Field>
      </div>
      <Attachments gallery owner={{ idea_id: idea.id }} files={files} />
      <section className="block">
        <h3>Enlaces</h3>
        <ul className="files">
          {links.map((l) => (
            <li key={l.id}>
              <a className="file" href={l.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /><span>{l.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</span></a>
              {canEdit && <button className="icon-btn" aria-label="Eliminar enlace" onClick={() => void remove('idea_links', { id: l.id })}><X size={14} /></button>}
            </li>
          ))}
        </ul>
        {canEdit && (
          <form className="quick" onSubmit={(e) => { e.preventDefault(); addLink() }}>
            <LinkIcon size={16} /><input placeholder="Pega un enlace y pulsa Intro" aria-label="Añadir enlace" value={link} onChange={(e) => setLink(e.target.value)} />
          </form>
        )}
      </section>
      <Comments owner={{ idea_id: idea.id }} />
      <footer className="dialog-foot">
        <span className="muted small-text">De {name(idea.created_by)}, {fmt(idea.created_at, "d 'de' MMMM")}</span>
        {canEdit && <button className="btn quiet" onClick={() => void del()}><Trash2 size={15} /> Eliminar</button>}
      </footer>
    </Dialog>
  )
}
