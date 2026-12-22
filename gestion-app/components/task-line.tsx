'use client'
import { useTable } from '@/lib/store'
import type { Task } from '@/lib/types'
import { dueLabel, today } from '@/lib/dates'
import { useCanEdit } from './ui'
import { Dot, NEUTRAL } from './color'
import { CheckButton, setTask } from './task-drawer'
import { useMe } from './session'

/** Fila breve, para las columnas estrechas. En las de hoy solo se indica la fecha si va con retraso. */
export function TaskLine({ task: t, onOpen, showDate = false }: { task: Task; onOpen: () => void; showDate?: boolean }) {
  const canEdit = useCanEdit()
  const done = t.status === 'completada'
  const late = !done && !!t.due_date && t.due_date < today()
  return (
    <li className={done ? 'done' : ''}>
      <CheckButton done={done} disabled={!canEdit} label={`Completar ${t.title}`} onChange={(v) => setTask(t.id, { status: v ? 'completada' : 'pendiente' })} />
      <button className="line" onClick={onOpen}>{t.title}</button>
      {t.color !== NEUTRAL && <Dot color={t.color} />}
      {t.due_date && (late || showDate) && <span className={`when ${late ? 'late' : ''}`}>{dueLabel(t.due_date)}</span>}
    </li>
  )
}

/** Lo pendiente que otra persona ha creado para quien ha entrado, primero lo que vence antes. */
export function useFromOthers(): Task[] {
  const me = useMe()
  return useTable('tasks')
    .filter((t) => t.assignee === me.id && t.created_by !== me.id && t.status !== 'completada')
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.created_at.localeCompare(b.created_at))
}
