'use client'
import { useState } from 'react'
import { MessageSquare, Paperclip, Plus, SlidersHorizontal } from 'lucide-react'
import { useTable } from '@/lib/store'
import { PRIORITY, type Task, type TaskStatus } from '@/lib/types'
import { dueLabel, today } from '@/lib/dates'
import { Avatar, Empty, Segmented, Select, useCanEdit, useOpen } from '@/components/ui'
import { CategoryManager, useCategories } from '@/components/categories'
import { CheckButton, setTask, TaskDrawer } from '@/components/task-drawer'
import { Dot, NEUTRAL } from '@/components/color'
import { TaskDialog } from '@/components/task-dialog'

type Filter = 'todas' | TaskStatus
const RANK = { alta: 0, media: 1, baja: 2 }
const FILTERS: [Filter, string][] = [['todas', 'Todas'], ['pendiente', 'Pendientes'], ['en_progreso', 'En progreso'], ['completada', 'Completadas']]

export default function Tasks() {
  const canEdit = useCanEdit()
  const tasks = useTable('tasks')
  const people = useTable('profiles').filter((p) => p.active)
  const categories = useCategories('tarea')
  const [filter, setFilter] = useState<Filter>('todas')
  const [person, setPerson] = useState('')
  const [category, setCategory] = useState('')
  const [managing, setManaging] = useState(false)
  const [creating, setCreating] = useState(false)
  const [open, setOpen] = useOpen()
  const current = tasks.find((t) => t.id === open)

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
        {canEdit && (
          <div className="row">
            <button className="btn" onClick={() => setManaging(true)}><SlidersHorizontal size={15} /> Categorías</button>
            <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> Nueva tarea</button>
          </div>
        )}
      </header>
      <div className="filters">
        <Segmented label="Estado" value={filter} options={FILTERS} onChange={setFilter} />
        <Select label="Responsable" value={person} onChange={setPerson} options={[['', 'Todas las personas'], ...people.map((p): [string, string] => [p.id, p.name])]} />
        <Select label="Categoría" value={category} onChange={setCategory} options={[['', 'Todas las categorías'], ...categories.map((c): [string, string] => [c.id, c.name])]} />
      </div>
      {!groups.length && <Empty>{tasks.length ? 'No hay tareas con estos filtros.' : 'Todavía no hay tareas.'}</Empty>}
      {groups.map((g) => (
        <section key={g.id} className="group">
          <h2>{g.name} <small>{g.list.length}</small></h2>
          <ul className="tasks">{g.list.map((t) => <TaskRow key={t.id} task={t} onOpen={() => setOpen(t.id)} />)}</ul>
        </section>
      ))}
      {current && <TaskDrawer key={current.id} task={current} onClose={() => setOpen(null)} />}
      {creating && (
        <TaskDialog
          preset={{ status: filter === 'en_progreso' ? 'en_progreso' : 'pendiente', assignee: person || null, category_id: category || null }}
          onClose={() => { setCreating(false); if (filter === 'completada') setFilter('todas') }} />
      )}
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
        <span className="task-title">{task.color !== NEUTRAL && <Dot color={task.color} />}{task.title}</span>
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
