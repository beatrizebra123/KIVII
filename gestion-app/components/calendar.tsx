'use client'
import { useEffect, useState } from 'react'
import { addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { update, useTable } from '@/lib/store'
import { EVENT_KIND, type CalEvent, type Task } from '@/lib/types'
import { capital, day, fmt, iso, today } from '@/lib/dates'
import { Empty, Person, Segmented, useCanEdit } from './ui'
import { useTodos } from './categories'
import { Dot, inkOn } from './color'
import { EventDialog } from './event-dialog'
import { CheckButton, setTask } from './task-drawer'

type View = 'mes' | 'semana' | 'lista'
const WEEK = { weekStartsOn: 1 } as const

/** Lo que se pinta en el calendario: lo creado en él y las tareas con fecha. */
type Item = {
  id: string; title: string; color: string; label: string; date: string; time: string | null; assignee: string | null
  completed: boolean; created_at: string; move: (date: string) => void; complete: (v: boolean) => void
}
const fromEvent = (e: CalEvent): Item => ({
  ...e, label: EVENT_KIND[e.kind],
  move: (date) => void update('events', e.id, { date }), complete: (completed) => void update('events', e.id, { completed }),
})
const fromTask = (t: Task): Item => ({
  ...t, label: 'Tarea', date: t.due_date!, time: null, completed: t.status === 'completada',
  move: (due_date) => setTask(t.id, { due_date }), complete: (v) => setTask(t.id, { status: v ? 'completada' : 'pendiente' }),
})
const order = (a: Item, b: Item) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.created_at.localeCompare(b.created_at)

function useNarrow() {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const q = matchMedia('(max-width: 720px)')
    const read = () => setNarrow(q.matches)
    read()
    q.addEventListener('change', read)
    return () => q.removeEventListener('change', read)
  }, [])
  return narrow
}

/** Calendario de Inicio. El mes a la vista lo guarda la página, que muestra su objetivo. */
export function Calendar({ cursor, setCursor, setOpen }: {
  cursor: Date; setCursor: (d: Date) => void; setOpen: (id: string) => void
}) {
  const canEdit = useCanEdit()
  const narrow = useNarrow()
  const events = [...useTable('events').map(fromEvent), ...useTodos().filter((t) => t.due_date).map(fromTask)].sort(order)
  const [view, setView] = useState<View>('mes')
  const [selected, setSelected] = useState(today)
  const [creating, setCreating] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }),
  )
  const days = view === 'semana'
    ? eachDayOfInterval({ start: startOfWeek(cursor, WEEK), end: endOfWeek(cursor, WEEK) })
    : eachDayOfInterval({ start: startOfWeek(startOfMonth(cursor), WEEK), end: endOfWeek(endOfMonth(cursor), WEEK) })
  const move = (n: number) => setCursor(view === 'semana' ? addWeeks(cursor, n) : addMonths(cursor, n))
  const title = view === 'semana'
    ? `${fmt(days[0], isSameMonth(days[0], days[6]) ? 'd' : 'd MMM')} – ${fmt(days[6], 'd MMM yyyy')}`
    : capital(fmt(cursor, 'MMMM yyyy'))
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null)
    const event = events.find((e) => e.id === active.id)
    if (event && over && over.id !== event.date) event.move(String(over.id))
  }
  const pick = (d: string) => { if (narrow) setSelected(d); else if (canEdit) setCreating(d) }
  const monthEvents = events.filter((e) => e.date.startsWith(fmt(cursor, 'yyyy-MM')))
  const compact = narrow && view === 'mes'
  const dragged = events.find((e) => e.id === dragging)

  return (
    <>
      <div className="filters between">
        <div className="row">
          <button className="icon-btn" aria-label="Anterior" onClick={() => move(-1)}><ChevronLeft size={18} /></button>
          <button className="icon-btn" aria-label="Siguiente" onClick={() => move(1)}><ChevronRight size={18} /></button>
          <h2 className="period" aria-live="polite">{title}</h2>
          <button className="btn quiet" onClick={() => { setCursor(new Date()); setSelected(today()) }}>Hoy</button>
        </div>
        <div className="row">
          <Segmented label="Vista" value={view} options={[['mes', 'Mes'], ['semana', 'Semana'], ['lista', 'Lista']]} onChange={setView} />
          {canEdit && <button className="btn primary" onClick={() => setCreating(narrow ? selected : today())}><Plus size={16} /> Nuevo</button>}
        </div>
      </div>
      {view === 'lista' ? (
        <Agenda events={monthEvents} onOpen={setOpen} empty="No hay nada este mes." />
      ) : (
        <DndContext id="calendario" sensors={sensors} collisionDetection={pointerWithin} onDragStart={(e) => setDragging(String(e.active.id))} onDragCancel={() => setDragging(null)} onDragEnd={onDragEnd}>
          <div className={`cal ${view} ${compact ? 'compact' : ''}`}>
            {!(narrow && view === 'semana') && days.slice(0, 7).map((d) => <div key={d.getTime()} className="cal-head">{fmt(d, compact ? 'EEEEE' : 'EEE')}</div>)}
            {days.map((d) => {
              const key = iso(d)
              return (
                <Day key={key} date={d} outside={view === 'mes' && !isSameMonth(d, cursor)} selected={compact && key === selected} onPick={() => pick(key)} withName={narrow && view === 'semana'}>
                  {events.filter((e) => e.date === key).map((e) => <Chip key={e.id} event={e} disabled={!canEdit} onOpen={() => (compact ? setSelected(key) : setOpen(e.id))} />)}
                </Day>
              )
            })}
          </div>
          <DragOverlay dropAnimation={null}>{dragged && <span className="chip" style={{ background: dragged.color, color: inkOn(dragged.color) }}><span>{dragged.title}</span></span>}</DragOverlay>
        </DndContext>
      )}
      {compact && (
        <section className="group">
          <h2>{capital(fmt(selected, "EEEE d 'de' MMMM"))}</h2>
          <Agenda events={events.filter((e) => e.date === selected)} onOpen={setOpen} empty="Nada este día." hideDate />
        </section>
      )}
      {creating && <EventDialog date={creating} onClose={() => setCreating(null)} />}
    </>
  )
}

function Day({ date, outside, selected, withName, onPick, children }: {
  date: Date; outside: boolean; selected: boolean; withName: boolean; onPick: () => void; children: React.ReactNode
}) {
  const key = iso(date)
  const { setNodeRef, isOver } = useDroppable({ id: key })
  return (
    <div ref={setNodeRef} className={`cal-day ${outside ? 'outside' : ''} ${isOver ? 'over' : ''} ${selected ? 'selected' : ''} ${key === today() ? 'today' : ''}`}
      onClick={(e) => { if (!(e.target as Element).closest('.chip')) onPick() }}>
      <button className="cal-num" aria-label={fmt(date, "EEEE d 'de' MMMM")}>{withName ? capital(fmt(date, 'EEE d')) : fmt(date, 'd')}</button>
      <div className="chips">{children}</div>
    </div>
  )
}

function Chip({ event, disabled, onOpen }: { event: Item; disabled: boolean; onOpen: () => void }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: event.id, disabled })
  return (
    <button ref={setNodeRef} {...listeners} {...attributes} aria-disabled={undefined} title={`${event.label}: ${event.title}`}
      className={`chip ${event.completed ? 'completed' : ''} ${isDragging ? 'ghost' : ''}`} style={{ background: event.color, color: inkOn(event.color) }} onClick={onOpen}>
      {event.completed && <Check size={12} strokeWidth={3} />}
      <span>{event.time && <b>{event.time.slice(0, 5)} </b>}{event.title}</span>
    </button>
  )
}

function Agenda({ events, onOpen, empty, hideDate = false }: { events: Item[]; onOpen: (id: string) => void; empty: string; hideDate?: boolean }) {
  const canEdit = useCanEdit()
  if (!events.length) return <Empty>{empty}</Empty>
  return (
    <ul className="tasks">
      {events.map((e) => (
        <li key={e.id} className={`task ${e.completed ? 'done' : ''}`}>
          <CheckButton done={e.completed} disabled={!canEdit} label={`Completar ${e.title}`} onChange={e.complete} />
          <button className="task-open" onClick={() => onOpen(e.id)}>
            <span className="task-title"><Dot color={e.color} />{e.title}</span>
            <span className="task-meta">
              <span>{e.label}</span>
              {(!hideDate || e.time) && <span>{hideDate ? '' : capital(fmt(day(e.date), 'EEE d MMM'))}{e.time && ` ${e.time.slice(0, 5)}`}</span>}
              <Person id={e.assignee} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
