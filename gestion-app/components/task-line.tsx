'use client'
import type { Task } from '@/lib/types'
import { dueLabel, today } from '@/lib/dates'
import { useCanEdit } from './ui'
import { useTodos } from './categories'
import { Dot, NEUTRAL } from './color'
import { CheckButton, setTask } from './task-drawer'
import { useMe } from './session'

/** Fila breve de «Tareas de hoy». La fecha solo se indica si va con retraso. */
export function TaskLine({ task: t, onOpen }: { task: Task; onOpen: () => void }) {
  const canEdit = useCanEdit()
  const done = t.status === 'completada'
  const late = !done && !!t.due_date && t.due_date < today()
  return (
    <li className={done ? 'done' : ''}>
      <CheckButton done={done} disabled={!canEdit} label={`Completar ${t.title}`} onChange={(v) => setTask(t.id, { status: v ? 'completada' : 'pendiente' })} />
      <button className="line" onClick={onOpen}>{t.title}</button>
      {t.color !== NEUTRAL && <Dot color={t.color} />}
      {late && <span className="when late">{dueLabel(t.due_date!)}</span>}
    </li>
  )
}

/** Puesta por una persona a otra. */
export const isFromOther = (t: Task) => !!t.assignee && t.assignee !== t.created_by

/** Lo pendiente que otra persona ha creado para quien ha entrado, primero lo que vence antes. */
export function useFromOthers(): Task[] {
  const me = useMe()
  return useTodos()
    .filter((t) => t.assignee === me.id && isFromOther(t) && t.status !== 'completada')
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.created_at.localeCompare(b.created_at))
}
