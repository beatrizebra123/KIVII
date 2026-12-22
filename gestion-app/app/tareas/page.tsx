'use client'
import { useState } from 'react'
import { MessageSquare, Paperclip, Plus, SlidersHorizontal } from 'lucide-react'
import { insert, useTable } from '@/lib/store'
import { PRIORITY, type Task, type TaskStatus } from '@/lib/types'
import { dueLabel, today } from '@/lib/dates'
import { Avatar, Empty, Segmented, Select, useCanEdit, useOpen } from '@/components/ui'
import { CategoryManager, useCategories } from '@/components/categories'
import { CheckButton, setTask, TaskDrawer } from '@/components/task-drawer'
import { useMe } from '@/components/session'

type Filter = 'todas' | TaskStatus
const RANK = { alta: 0, media: 1, baja: 2 }
const FILTERS: [Filter, string][] = [['todas', 'Todas'], ['pendiente', 'Pendientes'], ['en_progreso', 'En progreso'], ['completada', 'Completadas']]

export default function Tasks() {
  const me = useMe()
  const canEdit = useCanEdit()
  const tasks = useTable('tasks')
  const people = useTable('profiles').filter((p) => p.active)
  const categories = useCategories('tarea')
  const [filter, setFilter] = useState<Filter>('todas')
  const [person, setPerson] = useState('')
  const [category, setCategory] = useState('')
  const [managing, setManaging] = useState(false)
  const [title, setTitle] = useState('')
  const [open, setOpen] = useOpen()
  const current = tasks.find((t) => t.id === open)

  const add = () => {
    if (!title.trim()) return
    const now = new Date().toISOString()
    void insert('tasks', {
      id: crypto.randomUUID(), title: title.trim(), description: '', priority: 'media', due_date: null,
      status: filter === 'en_progreso' ? 'en_progreso' : 'pendiente', assignee: person || null, category_id: category || null,
      created_by: me.id, completed_at: null, created_at: now, updated_at: now,
    })
    setTitle('')
    if (filter === 'completada') setFilter('todas')
  }

  const shown = tasks
    .filter((t) => (filter === 'todas' || t.status === filter) && (!person || t.assignee === person) && (!category || t.category_id === category))
    .sort((a, b) =>
      Number(a.status === 'completada') - Number(b.status === 'completada')
      || (a.status === 'completada' ? (b.completed_at ?? '').localeCompare(a.completed_at ?? '') : 0)
      || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')
      || RANK[a.priority] - RANK[b.priority]
      || a.created_at.localeCompare(b.created_at))
  const known = new Set(categories.map((c) => c.id))
  const groups = [
    ...categories.map((c) => ({ id: c.id, name: c.name, list: shown.filter((t) => t.category_id === c.id) })),
    { id: '', name: 'Sin categoría', list: shown.filter((t) => !t.category_id || !known.has(t.category_id)) },
  ].filter((g) => g.list.length)

  return (
    <>
      <header className="page-head"><h1>Tareas</h1>
        {canEdit && <button className="btn" onClick={() => setManaging(true)}><SlidersHorizontal size={15} /> Categorías</button>}
      </header>
      <div className="filters">
        <Segmented label="Estado" value={filter} options={FILTERS} onChange={setFilter} />
        <Select label="Responsable" value={person} onChange={setPerson} options={[['', 'Todas las personas'], ...people.map((p): [string, string] => [p.id, p.name])]} />
        <Select label="Categoría" value={category} onChange={setCategory} options={[['', 'Todas las categorías'], ...categories.map((c): [string, string] => [c.id, c.name])]} />
      </div>
      {canEdit && (
        <form className="quick big" onSubmit={(e) => { e.preventDefault(); add() }}>
          <Plus size={18} />
          <input placeholder="Añade una tarea y pulsa Intro" aria-label="Nueva tarea" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
          {title.trim() && <button className="btn primary">Añadir</button>}
        </form>
      )}
      {!groups.length && <Empty>{tasks.length ? 'No hay tareas con estos filtros.' : 'Todavía no hay tareas. Escribe la primera arriba.'}</Empty>}
      {groups.map((g) => (
        <section key={g.id} className="group">
          <h2>{g.name} <small>{g.list.length}</small></h2>
          <ul className="tasks">{g.list.map((t) => <TaskRow key={t.id} task={t} onOpen={() => setOpen(t.id)} />)}</ul>
        </section>
      ))}
      {current && <TaskDrawer key={current.id} task={current} onClose={() => setOpen(null)} />}
      {managing && <CategoryManager kind="tarea" onClose={() => setManaging(false)} />}
    </>
  )
}

function TaskRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const canEdit = useCanEdit()
  const subtasks = useTable('subtasks').filter((s) => s.task_id === task.id)
  const comments = useTable('comments').filter((c) => c.task_id === task.id).length
  const files = useTable('attachments').filter((a) => a.task_id === task.id).length
  const done = task.status === 'completada'
  return (
    <li className={`task ${done ? 'done' : ''}`}>
      <CheckButton done={done} disabled={!canEdit} label={`Completar ${task.title}`} onChange={(v) => setTask(task.id, { status: v ? 'completada' : 'pendiente' })} />
      <button className="task-open" onClick={onOpen}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          {task.status === 'en_progreso' && <span className="tag">En progreso</span>}
          {task.priority !== 'media' && !done && <span className={`priority ${task.priority}`}>{PRIORITY[task.priority]}</span>}
          {subtasks.length > 0 && <span>{subtasks.filter((s) => s.done).length}/{subtasks.length}</span>}
          {comments > 0 && <span><MessageSquare size={13} /> {comments}</span>}
          {files > 0 && <span><Paperclip size={13} /> {files}</span>}
          {task.due_date && <span className={!done && task.due_date < today() ? 'late' : ''}>{dueLabel(task.due_date)}</span>}
          <Avatar id={task.assignee} />
        </span>
      </button>
    </li>
  )
}
