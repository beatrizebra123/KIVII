'use client'
import { useState } from 'react'
import { Image as ImageIcon, Lightbulb, ListChecks, MessageSquare, Paperclip, Plus, SlidersHorizontal } from 'lucide-react'
import { insert, useTable } from '@/lib/store'
import { PRIORITY, type Task } from '@/lib/types'
import { dueLabel, today } from '@/lib/dates'
import { Dialog, Empty, Person, Segmented, Select, useCanEdit, useName, useOpen } from '@/components/ui'
import { CategoryManager, useCategories, useIdeaCategory, useTodos } from '@/components/categories'
import { CheckButton, setTask, TaskDrawer } from '@/components/task-drawer'
import { Dot, NEUTRAL } from '@/components/color'
import { isFromOther } from '@/components/task-line'
import { Preview } from '@/components/files'
import { fileKind } from '@/lib/files'
import { useMe } from '@/components/session'
import { TaskDialog } from '@/components/task-dialog'

const RANK = { alta: 0, media: 1, baja: 2 }

export default function Tasks() {
  const me = useMe()
  const canEdit = useCanEdit()
  const tasks = useTable('tasks')
  const people = useTable('profiles').filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const categories = useCategories('tarea')
  const [person, setPerson] = useState('')
  const [category, setCategory] = useState('')
  const [managing, setManaging] = useState(false)
  const [creating, setCreating] = useState(false)
  const [noting, setNoting] = useState(false)
  const [converting, setConverting] = useState<Task | null>(null)
  const [open, setOpen] = useOpen()
  const current = tasks.find((t) => t.id === open)
  const ideaCategory = useIdeaCategory()
  const ideas = tasks
    .filter((t) => t.category_id === ideaCategory && (!person || t.created_by === person))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  // Primero lo que ha puesto otra persona, luego lo que vence antes; lo hecho, al final.
  const shown = useTodos()
    .filter((t) => (!person || t.assignee === person) && (!category || t.category_id === category))
    .sort((a, b) =>
      Number(a.status === 'completada') - Number(b.status === 'completada')
      || (a.status === 'completada' ? (b.completed_at ?? '').localeCompare(a.completed_at ?? '') : 0)
      || Number(isFromOther(b)) - Number(isFromOther(a))
      || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')
      || RANK[a.priority] - RANK[b.priority]
      || a.created_at.localeCompare(b.created_at))
  const columns = people.filter((p) => !person || p.id === person)
  const loose = shown.filter((t) => !people.some((p) => p.id === t.assignee))

  return (
    <>
      <header className="page-head"><h1>Tareas</h1>
        {canEdit && (
          <div className="row">
            <button className="btn" onClick={() => setManaging(true)}><SlidersHorizontal size={15} /> Categorías</button>
            {ideaCategory && <button className="btn pink" onClick={() => setNoting(true)}><Lightbulb size={16} /> Nueva idea</button>}
            <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> Nueva tarea</button>
          </div>
        )}
      </header>
      <div className="filters">
        <Segmented label="Persona" value={person} options={[['', 'Todas'], ...people.map((p): [string, string] => [p.id, p.name])]} onChange={setPerson} />
        <Select label="Categoría" value={category} onChange={setCategory} options={[['', 'Todas las categorías'], ...categories.map((c): [string, string] => [c.id, c.name])]} />
      </div>
      {loose.length > 0 && (
        <section className="group" aria-label="Sin responsable">
          <h2>Sin responsable <small>{loose.length}</small></h2>
          <ul className="tasks">{loose.map((t) => <TaskRow key={t.id} task={t} onOpen={() => setOpen(t.id)} />)}</ul>
        </section>
      )}
      <div className="board">
        {(!category || category !== ideaCategory) && columns.map((p) => {
          const list = shown.filter((t) => t.assignee === p.id)
          return (
            <section key={p.id} className="column" aria-label={p.name}>
              <h2>{p.name} <small>{list.length}</small></h2>
              <ul className="tasks">{list.map((t) => <TaskRow key={t.id} task={t} onOpen={() => setOpen(t.id)} />)}</ul>
              {!list.length && <Empty>Sin tareas.</Empty>}
            </section>
          )
        })}
        {ideaCategory && (!category || category === ideaCategory) && (
          <IdeaColumn id={ideaCategory} name={categories.find((c) => c.is_idea)!.name} list={ideas} onOpen={setOpen} onConvert={setConverting} />
        )}
      </div>
      {current && <TaskDrawer key={current.id} task={current} onClose={() => setOpen(null)} />}
      {creating && (
        <TaskDialog
          preset={{ assignee: person || me.id, category_id: category || null }}
          onClose={() => setCreating(false)} />
      )}
      {noting && ideaCategory && <TaskDialog asIdea preset={{ category_id: ideaCategory }} onClose={() => setNoting(false)} />}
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
          <IdeaNote key={t.id} idea={t} onOpen={() => onOpen(t.id)} onConvert={canEdit ? () => onConvert(t) : undefined} />
        ))}
      </ul>
    </section>
  )
}

function IdeaNote({ idea, onOpen, onConvert }: { idea: Task; onOpen: () => void; onConvert?: () => void }) {
  const photos = useTable('attachments').filter((a) => a.task_id === idea.id && fileKind(a) === 'image')
  const [viewing, setViewing] = useState(false)
  return (
    <li className="idea-note">
      <button className="line" onClick={onOpen}>{idea.title}{idea.description.trim() && <span className="excerpt">{idea.description}</span>}</button>
      {photos.length > 0 && (
        <button className="to-task" aria-label={`Abrir ${photos.length > 1 ? 'fotos' : 'foto'} de «${idea.title}»`} onClick={() => setViewing(true)}>
          <ImageIcon size={14} /> {photos.length > 1 ? `Abrir fotos (${photos.length})` : 'Abrir foto'}
        </button>
      )}
      <div className="row">
        <Person id={idea.created_by} />
        {onConvert && <button className="to-task" aria-label={`Convertir «${idea.title}» en tarea`} onClick={onConvert}><ListChecks size={14} /> Convertir en tarea</button>}
      </div>
      {viewing && (
        <Dialog type="modal" title={idea.title} onClose={() => setViewing(false)}>
          {photos.map((f) => <Preview key={f.id} file={f} />)}
        </Dialog>
      )}
    </li>
  )
}

function TaskRow({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const canEdit = useCanEdit()
  const subtasks = useTable('subtasks').filter((s) => s.task_id === task.id)
  const comments = useTable('comments').filter((c) => c.task_id === task.id).length
  const files = useTable('attachments').filter((a) => a.task_id === task.id).length
  const done = task.status === 'completada'
  const name = useName()
  const category = useTable('categories').find((c) => c.id === task.category_id)?.name
  return (
    <li className={`task ${done ? 'done' : ''}`}>
      <CheckButton done={done} disabled={!canEdit} label={`Completar ${task.title}`} onChange={(v) => setTask(task.id, { status: v ? 'completada' : 'pendiente' })} />
      <button className="task-open" onClick={onOpen}>
        <span className="task-title">{task.color !== NEUTRAL && <Dot color={task.color} />}{task.title}</span>
        <span className="task-meta">
          {!done && isFromOther(task) && <span className="tag from">De {name(task.created_by)}</span>}
          {category && <span className="tag">{category}</span>}
          {task.status === 'en_progreso' && <span>En progreso</span>}
          {task.priority !== 'media' && !done && <span className={`priority ${task.priority}`}>{PRIORITY[task.priority]}</span>}
          {subtasks.length > 0 && <span>{subtasks.filter((s) => s.done).length}/{subtasks.length}</span>}
          {comments > 0 && <span><MessageSquare size={13} /> {comments}</span>}
          {files > 0 && <span><Paperclip size={13} /> {files}</span>}
          {task.due_date && <span className={!done && task.due_date < today() ? 'late' : ''}>{dueLabel(task.due_date)}</span>}
        </span>
      </button>
    </li>
  )
}
