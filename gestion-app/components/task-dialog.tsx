'use client'
import { useState } from 'react'
import { insert } from '@/lib/store'
import { PRIORITY, type Task } from '@/lib/types'
import { dueLabel } from '@/lib/dates'
import { Dialog, Field, PersonSelect, Select } from './ui'
import { CategorySelect } from './categories'
import { toast } from './feedback'
import { useMe } from './session'

/** Tarea nueva. `preset` trae lo que ya se sabe: la fecha de hoy en Inicio o los filtros puestos en Tareas. */
export function TaskDialog({ preset, onClose }: { preset?: Partial<Task>; onClose: () => void }) {
  const me = useMe()
  const [draft, setDraft] = useState<Task>(() => {
    const now = new Date().toISOString()
    return {
      id: crypto.randomUUID(), title: '', description: '', status: 'pendiente', priority: 'media', due_date: null, assignee: null,
      category_id: null, created_by: me.id, completed_at: null, created_at: now, updated_at: now, ...preset,
    }
  })
  const set = (patch: Partial<Task>) => setDraft((d) => ({ ...d, ...patch }))
  const create = () => {
    if (!draft.title.trim()) return
    void insert('tasks', { ...draft, title: draft.title.trim() })
    toast(draft.due_date ? `Tarea creada. Fecha: ${dueLabel(draft.due_date).toLowerCase()}.` : 'Tarea creada, sin fecha.')
    onClose()
  }
  return (
    <Dialog type="modal" title="Nueva tarea" onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); create() }}>
        <input className="title-input" autoFocus required maxLength={300} placeholder="Título" aria-label="Título" value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        <textarea rows={3} placeholder="Descripción" aria-label="Descripción" value={draft.description} onChange={(e) => set({ description: e.target.value })} />
        <div className="fields">
          <Field label="Fecha"><input type="date" value={draft.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value || null })} /></Field>
          <Field label="Responsable"><PersonSelect value={draft.assignee} onChange={(assignee) => set({ assignee })} /></Field>
          <Field label="Prioridad"><Select value={draft.priority} options={PRIORITY} onChange={(priority) => set({ priority })} /></Field>
          <Field label="Categoría"><CategorySelect kind="tarea" value={draft.category_id} onChange={(category_id) => set({ category_id })} /></Field>
        </div>
        <div className="actions"><button className="btn primary">Crear</button></div>
      </form>
    </Dialog>
  )
}
