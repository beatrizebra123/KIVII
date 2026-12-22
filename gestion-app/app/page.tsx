'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { endOfMonth } from 'date-fns'
import { insert, update, useTable } from '@/lib/store'
import { dueLabel, fmt, iso, today } from '@/lib/dates'
import { AutoText, Empty, useCanEdit, useOpen } from '@/components/ui'
import { Calendar } from '@/components/calendar'
import { EventDialog, COLORS } from '@/components/event-dialog'
import { CheckButton, setTask, TaskDrawer } from '@/components/task-drawer'
import { useMe } from '@/components/session'

export default function Home() {
  const [cursor, setCursor] = useState(() => new Date())
  const [open, setOpen] = useOpen()
  const event = useTable('events').find((e) => e.id === open)
  const task = useTable('tasks').find((t) => t.id === open)
  return (
    <>
      <MonthGoal key={fmt(cursor, 'yyyy-MM')} month={cursor} />
      <div className="home">
        <section aria-label="Calendario"><Calendar cursor={cursor} setCursor={setCursor} setOpen={setOpen} /></section>
        <DayTasks onOpen={setOpen} />
      </div>
      {event && <EventDialog key={event.id} event={event} onClose={() => setOpen(null)} />}
      {task && <TaskDrawer key={task.id} task={task} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Los objetivos del calendario con fecha en ese mes. Al escribirlo aquí se guarda en su último día. */
function MonthGoal({ month }: { month: Date }) {
  const me = useMe()
  const canEdit = useCanEdit()
  const [title, setTitle] = useState('')
  const goals = useTable('events')
    .filter((e) => e.kind === 'objetivo' && e.date.startsWith(fmt(month, 'yyyy-MM')))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))
  const add = () => {
    if (!title.trim()) return
    const now = new Date().toISOString()
    void insert('events', {
      id: crypto.randomUUID(), title: title.trim(), description: '', kind: 'objetivo', date: iso(endOfMonth(month)), time: null,
      color: COLORS[0], assignee: null, completed: false, created_by: me.id, created_at: now, updated_at: now,
    })
    setTitle('')
  }
  const name = fmt(month, 'MMMM')
  return (
    <section className="goal">
      <h1>{goals.length > 1 ? 'Objetivos' : 'Objetivo'} de {name}</h1>
      <ul>
        {goals.map((g) => (
          <li key={g.id} className={g.completed ? 'done' : ''}>
            <CheckButton done={g.completed} disabled={!canEdit} label={`Completar ${g.title}`} onChange={(completed) => void update('events', g.id, { completed })} />
            <AutoText value={g.title} required maxLength={300} readOnly={!canEdit} aria-label="Objetivo del mes" onSave={(v) => void update('events', g.id, { title: v.trim() })} />
          </li>
        ))}
      </ul>
      {!goals.length && (canEdit
        ? <form onSubmit={(e) => { e.preventDefault(); add() }}>
            <input placeholder={`Escribe el objetivo de ${name}`} aria-label={`Objetivo de ${name}`} maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={add} />
          </form>
        : <Empty>Sin objetivo este mes.</Empty>)}
    </section>
  )
}

/** Lo que vence hoy, lo atrasado y lo que se ha completado hoy. */
function DayTasks({ onOpen }: { onOpen: (id: string) => void }) {
  const me = useMe()
  const canEdit = useCanEdit()
  const [title, setTitle] = useState('')
  const now = today()
  const tasks = useTable('tasks')
    .filter((t) => (t.status === 'completada'
      ? !!t.due_date && t.due_date <= now && (t.due_date === now || (!!t.completed_at && iso(new Date(t.completed_at)) === now))
      : !!t.due_date && t.due_date <= now))
    .sort((a, b) => Number(a.status === 'completada') - Number(b.status === 'completada')
      || a.due_date!.localeCompare(b.due_date!) || a.created_at.localeCompare(b.created_at))
  const add = () => {
    if (!title.trim()) return
    const at = new Date().toISOString()
    void insert('tasks', {
      id: crypto.randomUUID(), title: title.trim(), description: '', status: 'pendiente', priority: 'media', due_date: now,
      assignee: null, category_id: null, created_by: me.id, completed_at: null, created_at: at, updated_at: at,
    })
    setTitle('')
  }
  return (
    <section className="day-list">
      <h2>Tareas de hoy <Link href="/tareas">Ver todas</Link></h2>
      {canEdit && (
        <form className="quick" onSubmit={(e) => { e.preventDefault(); add() }}>
          <Plus size={16} /><input placeholder="Añade una para hoy" aria-label="Nueva tarea para hoy" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
        </form>
      )}
      {!tasks.length && <Empty>Nada para hoy.</Empty>}
      <ul className="lines">
        {tasks.map((t) => {
          const done = t.status === 'completada'
          return (
            <li key={t.id} className={done ? 'done' : ''}>
              <CheckButton done={done} disabled={!canEdit} label={`Completar ${t.title}`} onChange={(v) => setTask(t.id, { status: v ? 'completada' : 'pendiente' })} />
              <button className="line" onClick={() => onOpen(t.id)}>{t.title}</button>
              {!done && t.due_date! < now && <span className="when late">{dueLabel(t.due_date!)}</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
