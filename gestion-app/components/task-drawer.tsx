'use client'
import { useState } from 'react'
import { Check, ListChecks, Plus, Trash2, X } from 'lucide-react'
import { insert, remove, rows, update, useTable } from '@/lib/store'
import { removeFiles } from '@/lib/files'
import { PRIORITY, TASK_STATUS, type Task } from '@/lib/types'
import { AutoText, Dialog, Field, PersonSelect, Select, useCanEdit, useName } from './ui'
import { Attachments } from './files'
import { Comments } from './comments'
import { CategorySelect, useIdeaCategory } from './categories'
import { ColorPicker } from './color'
import { TaskDialog } from './task-dialog'
import { confirmar } from './feedback'
import { fmt } from '@/lib/dates'

export const setTask = (id: string, patch: Partial<Task>) => void update('tasks', id, patch)

export function CheckButton({ done, label, onChange, disabled }: { done: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button role="checkbox" aria-checked={done} aria-label={label} className="tick" disabled={disabled} onClick={() => onChange(!done)}>
      {done && <Check size={14} strokeWidth={3} />}
    </button>
  )
}

export function TaskDrawer({ task, onClose }: { task: Task; onClose: () => void }) {
  const canEdit = useCanEdit()
  const name = useName()
  const subtasks = useTable('subtasks').filter((s) => s.task_id === task.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const files = useTable('attachments').filter((a) => a.task_id === task.id)
  const [sub, setSub] = useState('')
  const [converting, setConverting] = useState(false)
  const ideaCategory = useIdeaCategory()
  const isIdea = !!ideaCategory && task.category_id === ideaCategory
  const set = (patch: Partial<Task>) => setTask(task.id, patch)

  const del = async () => {
    if (!(await confirmar(isIdea ? '¿Eliminar esta idea?' : '¿Eliminar esta tarea?', isIdea ? 'Se borran también sus comentarios y archivos.' : 'Se borran también sus subtareas, comentarios y archivos.'))) return
    if (!(await removeFiles(rows('attachments').filter((a) => a.task_id === task.id).map((a) => a.path)))) return
    onClose()
    void remove('tasks', { id: task.id })
  }
  const addSub = () => {
    if (!sub.trim()) return
    void insert('subtasks', { id: crypto.randomUUID(), task_id: task.id, title: sub.trim(), done: false, created_at: new Date().toISOString() })
    setSub('')
  }

  return (
    <Dialog title={task.title} onClose={onClose} head={isIdea ? <span className="muted">Idea</span> :
      <div className="row">
        <CheckButton done={task.status === 'completada'} disabled={!canEdit} label="Completada" onChange={(v) => set({ status: v ? 'completada' : 'pendiente' })} />
        <span className="muted">{TASK_STATUS[task.status]}</span>
      </div>
    }>
      <AutoText className="title-input" value={task.title} required maxLength={300} readOnly={!canEdit} aria-label="Título" onSave={(v) => set({ title: v.trim() })} />
      <AutoText multiline value={task.description} readOnly={!canEdit} placeholder={canEdit ? 'Añade una descripción' : 'Sin descripción'} aria-label="Descripción" onSave={(description) => set({ description })} />
      {isIdea ? canEdit && <button className="btn primary fit" onClick={() => setConverting(true)}><ListChecks size={16} /> Convertir en tarea</button> : <>
      <div className="fields">
        <Field label="Estado"><Select value={task.status} options={TASK_STATUS} disabled={!canEdit} onChange={(status) => set({ status })} /></Field>
        <Field label="Responsable"><PersonSelect value={task.assignee} disabled={!canEdit} onChange={(assignee) => set({ assignee })} /></Field>
        <Field label="Prioridad"><Select value={task.priority} options={PRIORITY} disabled={!canEdit} onChange={(priority) => set({ priority })} /></Field>
        <Field label="Fecha"><input type="date" value={task.due_date ?? ''} disabled={!canEdit} onChange={(e) => set({ due_date: e.target.value || null })} /></Field>
        <Field label="Categoría"><CategorySelect kind="tarea" value={task.category_id} disabled={!canEdit} onChange={(category_id) => set({ category_id })} /></Field>
      </div>
      <ColorPicker value={task.color} disabled={!canEdit} onChange={(color) => set({ color })} />
      <section className="block">
        <h3>Subtareas {subtasks.length > 0 && <small>{subtasks.filter((s) => s.done).length} de {subtasks.length}</small>}</h3>
        <ul className="subtasks">
          {subtasks.map((s) => (
            <li key={s.id} className={s.done ? 'done' : ''}>
              <CheckButton done={s.done} label={s.title} disabled={!canEdit} onChange={(done) => void update('subtasks', s.id, { done })} />
              <AutoText value={s.title} required maxLength={300} readOnly={!canEdit} aria-label="Subtarea" onSave={(v) => void update('subtasks', s.id, { title: v.trim() })} />
              {canEdit && <button className="icon-btn" aria-label={`Eliminar ${s.title}`} onClick={() => void remove('subtasks', { id: s.id })}><X size={14} /></button>}
            </li>
          ))}
        </ul>
        {canEdit && (
          <form className="quick" onSubmit={(e) => { e.preventDefault(); addSub() }}>
            <Plus size={16} /><input placeholder="Añadir subtarea" aria-label="Añadir subtarea" maxLength={300} value={sub} onChange={(e) => setSub(e.target.value)} />
          </form>
        )}
      </section>
      </>}
      <Attachments gallery owner={{ task_id: task.id }} files={files} />
      <Comments owner={{ task_id: task.id }} />
      <footer className="dialog-foot">
        <span className="muted small-text">{isIdea ? 'Apuntada' : 'Creada'} por {name(task.created_by)} el {fmt(task.created_at, "d 'de' MMMM")}</span>
        {canEdit && <button className="btn quiet" onClick={() => void del()}><Trash2 size={15} /> Eliminar</button>}
      </footer>
      {converting && <TaskDialog idea={task} onClose={() => setConverting(false)} />}
    </Dialog>
  )
}
