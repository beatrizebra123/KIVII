'use client'
import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { insert, remove, update, useTable } from '@/lib/store'
import type { Category, Task } from '@/lib/types'
import { AutoText, Dialog, Select } from './ui'
import { confirmar } from './feedback'

export const useCategories = (kind: Category['kind']) =>
  useTable('categories').filter((c) => c.kind === kind).sort((a, b) => Number(b.is_idea) - Number(a.is_idea) || a.name.localeCompare(b.name, 'es'))

/** La categoría de tareas donde solo se apuntan ideas: sin check, fecha ni responsable hasta convertirlas. */
export const useIdeaCategory = () => useTable('categories').find((c) => c.is_idea)?.id

/** Las tareas de verdad, sin las ideas apuntadas. */
export function useTodos(): Task[] {
  const idea = useIdeaCategory()
  return useTable('tasks').filter((t) => !idea || t.category_id !== idea)
}

export function CategorySelect({ kind, value, onChange, disabled, withIdea = true }: {
  kind: Category['kind']; value: string | null; onChange: (v: string | null) => void; disabled?: boolean; withIdea?: boolean
}) {
  const list = useCategories(kind).filter((c) => withIdea || !c.is_idea)
  return (
    <Select value={value ?? ''} disabled={disabled} onChange={(v) => onChange(v || null)}
      options={[['', 'Sin categoría'], ...list.map((c): [string, string] => [c.id, c.name])]} />
  )
}

export function CategoryManager({ kind, onClose }: { kind: Category['kind']; onClose: () => void }) {
  const list = useCategories(kind)
  const [name, setName] = useState('')
  const add = () => {
    if (!name.trim()) return
    void insert('categories', { id: crypto.randomUUID(), kind, name: name.trim(), is_idea: false, created_at: new Date().toISOString() })
    setName('')
  }
  const del = async (c: Category) => {
    if (await confirmar(`¿Eliminar la categoría «${c.name}»?`, 'Lo que haya dentro no se borra: queda sin categoría.')) void remove('categories', { id: c.id })
  }
  return (
    <Dialog type="modal" title="Categorías" onClose={onClose}>
      <ul className="plain-list">
        {list.map((c) => (
          <li key={c.id}>
            <AutoText value={c.name} required maxLength={60} aria-label="Nombre de la categoría" onSave={(v) => void update('categories', c.id, { name: v.trim() })} />
            {!c.is_idea && <button className="icon-btn" aria-label={`Eliminar ${c.name}`} onClick={() => void del(c)}><Trash2 size={15} /></button>}
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={(e) => { e.preventDefault(); add() }}>
        <input className="grow" placeholder="Nueva categoría" aria-label="Nueva categoría" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary"><Plus size={15} /> Añadir</button>
      </form>
    </Dialog>
  )
}
