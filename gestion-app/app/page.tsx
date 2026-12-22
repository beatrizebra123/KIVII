'use client'
import Link from 'next/link'
import { ArrowRight, Lock } from 'lucide-react'
import { addDays } from 'date-fns'
import { update, useTable } from '@/lib/store'
import { fileKind } from '@/lib/files'
import { EVENT_KIND, IDEA_STATUS } from '@/lib/types'
import { ago, capital, dueLabel, fmt, iso, today } from '@/lib/dates'
import { Avatar, Empty, useCanEdit } from '@/components/ui'
import { CheckButton, setTask } from '@/components/task-drawer'
import { KindIcon, Thumb } from '@/components/files'
import { useMe } from '@/components/session'

const newest = (a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at)

function Panel({ title, href, count, children, wide }: { title: string; href: string; count?: number; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`panel ${wide ? 'wide' : ''}`}>
      <header><h2>{title} {!!count && <small>{count}</small>}</h2><Link href={href} aria-label={`Ir a ${title}`}><ArrowRight size={17} /></Link></header>
      {children}
    </section>
  )
}

export default function Dashboard() {
  const me = useMe()
  const canEdit = useCanEdit()
  const now = today()
  const soon = iso(addDays(new Date(), 30))
  const allTasks = useTable('tasks')
  const events = useTable('events')
  const files = useTable('attachments')
  const ideas = [...useTable('ideas')].sort(newest).slice(0, 4)
  const docs = [...useTable('documents')].sort(newest).slice(0, 5)
  const tasks = allTasks.filter((t) => t.status !== 'completada')
    .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || newest(a, b))
  const goals = events.filter((e) => e.kind === 'objetivo' && !e.completed).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5)
  const dates = [
    ...events.filter((e) => e.kind !== 'objetivo' && !e.completed && e.date >= now && e.date <= soon)
      .map((e) => ({ id: e.id, title: e.title, date: e.date, note: EVENT_KIND[e.kind], color: e.color, href: `/calendario?abrir=${e.id}` })),
    ...tasks.filter((t) => t.due_date && t.due_date >= now && t.due_date <= soon)
      .map((t) => ({ id: t.id, title: t.title, date: t.due_date!, note: 'Tarea', color: '#D9D2CC', href: `/tareas?abrir=${t.id}` })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6)

  return (
    <>
      <header className="page-head home"><div><h1>Hola, {me.name.split(' ')[0]}</h1><p className="muted">{capital(fmt(new Date(), "EEEE d 'de' MMMM"))}</p></div></header>
      <div className="panels">
        <Panel title="Tareas pendientes" href="/tareas" count={tasks.length}>
          {!tasks.length && <Empty>No hay tareas pendientes.</Empty>}
          <ul className="lines">
            {tasks.slice(0, 7).map((t) => (
              <li key={t.id}>
                <CheckButton done={false} disabled={!canEdit} label={`Completar ${t.title}`} onChange={() => setTask(t.id, { status: 'completada' })} />
                <Link href={`/tareas?abrir=${t.id}`}>{t.title}</Link>
                {t.due_date && <span className={`when ${t.due_date < now ? 'late' : ''}`}>{dueLabel(t.due_date)}</span>}
                <Avatar id={t.assignee} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Próximos objetivos" href="/calendario">
          {!goals.length && <Empty>No hay objetivos abiertos.</Empty>}
          <ul className="lines">
            {goals.map((e) => (
              <li key={e.id}>
                <CheckButton done={false} disabled={!canEdit} label={`Completar ${e.title}`} onChange={() => void update('events', e.id, { completed: true })} />
                <Link href={`/calendario?abrir=${e.id}`}>{e.title}</Link>
                <span className={`when ${e.date < now ? 'late' : ''}`}>{dueLabel(e.date)}</span>
                <Avatar id={e.assignee} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Fechas importantes" href="/calendario">
          {!dates.length && <Empty>Nada en los próximos 30 días.</Empty>}
          <ul className="lines">
            {dates.map((d) => (
              <li key={d.id}><i className="dot" style={{ background: d.color }} /><Link href={d.href}>{d.title}</Link><span className="when">{d.note} · {dueLabel(d.date)}</span></li>
            ))}
          </ul>
        </Panel>
        <Panel title="Documentos recientes" href="/documentos">
          {!docs.length && <Empty>Todavía no hay documentos.</Empty>}
          <ul className="lines">
            {docs.map((d) => (
              <li key={d.id}><KindIcon file={d} /><Link href={`/documentos?abrir=${d.id}`}>{d.name}</Link>{d.restricted && <Lock size={13} aria-label="Acceso restringido" />}<span className="when">{ago(d.created_at)}</span></li>
            ))}
          </ul>
        </Panel>
        <Panel title="Últimas ideas" href="/ideas" wide>
          {!ideas.length && <Empty>Todavía no hay ideas.</Empty>}
          <ul className="ideas mini">
            {ideas.map((i) => {
              const cover = files.filter((f) => f.idea_id === i.id && fileKind(f) === 'image').sort((a, b) => newest(b, a))[0]
              return (
                <li key={i.id}><Link className="idea" href={`/ideas?abrir=${i.id}`}>
                  {cover && <span className="cover"><Thumb file={cover} /></span>}
                  <span className="idea-text"><span className={`tag ${i.status}`}>{IDEA_STATUS[i.status]}</span><strong>{i.title || 'Sin título'}</strong></span>
                </Link></li>
              )
            })}
          </ul>
        </Panel>
      </div>
    </>
  )
}
