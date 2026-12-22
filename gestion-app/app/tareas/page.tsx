'use client'
import { useState } from 'react'
import { ListChecks, MessageSquare, Paperclip, Plus, SlidersHorizontal } from 'lucide-react'
import { insert, useTable } from '@/lib/store'
import { PRIORITY, type Task } from '@/lib/types'
import { dueLabel, today } from '@/lib/dates'
import { Empty, Person, Segmented, Select, useCanEdit, useName, useOpen } from '@/components/ui'
import { CategoryManager, useCategories, useIdeaCategory, useTodos } from '@/components/categories'
import { CheckButton, setTask, TaskDrawer } from '@/components/task-drawer'
import { Dot, NEUTRAL } from '@/components/color'
import { TaskLine, useFromOthers } from '@/components/task-line'
import { useMe } from '@/components/session'
import { TaskDialog } from '@/components/task-dialog'

const RANK = { alta: 0, media: 1, baja: 2 }

export default function Tasks() {
  const canEdit = useCanEdit()
  const tasks = useTable('tasks')
  const people = useTable('profiles').filter((p) => p.active).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const categories = useCategories('tarea')
  const [person, setPerson] = useState('')
  const [category, setCategory] = useState('')
  const [managing, setManaging] = useState(false)
  const [creating, setCreating] = useState(false)
  const [converting, setConverting] = useState<Task | null>(null)
  const [open, setOpen] = useOpen()
  const current = tasks.find((t) => t.id === open)
  const name = useName()
  const fromOthers = useFromOthers()
  const senders = [...new Set(fromOthers.map((t) => t.created_by))]

  const ideaCategory = useIdeaCategory()
  const ideas = tasks
    .filter((t) => t.category_id === ideaCategory && (!person || t.created_by === person))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const shown = useTodos()
    .filter((t) => (!person || t.assignee === person) && (!category || t.category_id === category))
    .sort((a, b) =>
      Number(a.status === 'completada') - Number(b.status === 'completada')
      || (a.status === 'completada' ? (b.completed_at ?? '').localeCompare(a.completed_at ?? '') : 0)
      || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')
      || RANK[a.priority] - RANK[b.priority]
      || a.created_at.localeCompare(b.created_at))
  const known = new Set(categories.map((c) => c.id))
  const groups = [
    ...categories.filter((c) => !c.is_idea).map((c) => ({ id: c.id, name: c.name, list: shown.filter((t) => t.category_id === c.id) })),
    { id: '', name: 'Sin categoría', list: shown.filter((t) => !t.category_id || !known.has(t.category_id)) },
  ].filter((g) => (g.id ? !category || g.id === category : g.list.length))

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
        <Segmented label="Persona" value={person} options={[['', 'Todas'], ...people.map((p): [string, string] => [p.id, p.name])]} onChange={setPerson} />
        <Select label="Categoría" value={category} onChange={setCategory} options={[['', 'Todas las categorías'], ...categories.map((c): [string, string] => [c.id, c.name])]} />
      </div>
      <div className="board">
        {senders.map((id) => (
          <section key={id} className="column inbox" aria-label={`De ${name(id)}, para revisar`}>
            <h2>De {name(id)}, para revisar</h2>
            <ul className="lines">
              {fromOthers.filter((t) => t.created_by === id).map((t) => <TaskLine key={t.id} task={t} showDate onOpen={() => setOpen(t.id)} />)}
            </ul>
          </section>
        ))}
        {ideaCategory && (!category || category === ideaCategory) && (
          <IdeaColumn id={ideaCategory} name={categories.find((c) => c.is_idea)!.name} list={ideas} onOpen={setOpen} onConvert={setConverting} />
        )}
        {groups.map((g) => (
          <section key={g.id} className={`column ${g.list.length ? '' : 'vacant'}`} aria-label={g.name}>
            <h2>{g.name} <small>{g.list.length}</small></h2>
            <ul className="tasks">{g.list.map((t) => <TaskRow key={t.id} task={t} onOpen={() => setOpen(t.id)} />)}</ul>
          </section>
        ))}
      </div>
      {!shown.length && category !== ideaCategory && <Empty>{tasks.length ? 'No hay tareas con estos filtros.' : 'Todavía no hay tareas.'}</Empty>}
      {current && <TaskDrawer key={current.id} task={current} onClose={() => setOpen(null)} />}
      {creating && (
        <TaskDialog
          preset={{ assignee: person || null, category_id: category || null }}
          onClose={() => setCreating(false)} />
      )}
      {converting && <TaskDialog key={converting.id} idea={converting} onClose={() => setConverting(null)} />}
      {managing && <CategoryManager kind="tarea" onClose={() => setManaging(false)} />}
    </>
  )
}

/** Ideas sueltas: se apuntan con solo el título y no llevan check hasta que alguien las convierte en tarea. */
function IdeaColumn({ id, name, list, onOpen, onConvert }: {
  id: string; name: string; list: Task[]; onOpen: (id: string) => void; onConvert: (t: Task) => void
}) {
  const me = useMe()
  const canEdit = useCanEdit()
  const [title, setTitle] = useState('')
  const add = () => {
    if (!title.trim()) return
    const now = new Date().toISOString()
    void insert('tasks', {
      id: crypto.randomUUID(), title: title.trim(), description: '', status: 'pendiente', priority: 'media', due_date: null, assignee: null,
      category_id: id, color: NEUTRAL, created_by: me.id, completed_at: null, created_at: now, updated_at: now,
    })
    setTitle('')
  }
  return (
    <section className="column ideas-column" aria-label={name}>
      <h2>{name} <small>{list.length}</small></h2>
      {canEdit && (
        <form className="quick" onSubmit={(e) => { e.preventDefault(); add() }}>
          <Plus size={16} /><input placeholder="Apunta una idea" aria-label="Nueva idea" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
        </form>
      )}
      <ul>
        {list.map((t) => (
          <li key={t.id} className="idea-note">
            <button className="line" onClick={() => onOpen(t.id)}>{t.title}</button>
            <div className="row">
              <Person id={t.created_by} />
              {canEdit && <button className="to-task" aria-label={`Convertir «${t.title}» en tarea`} onClick={() => onConvert(t)}><ListChecks size={14} /> Convertir en tarea</button>}
            </div>
          </li>
        ))}
      </ul>
    </section>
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
          <Person id={task.assignee} />
        </span>
      </button>
    </li>
  )
}
