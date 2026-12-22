'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Suspense, type ReactNode } from 'react'
import { CalendarDays, FileText, Home, Lightbulb, ListChecks, LogOut, Users } from 'lucide-react'
import { Feedback } from './feedback'
import { Logo, SessionGate, signOut, useMe } from './session'
import { Avatar, SaveState } from './ui'

const NAV = [
  ['/', 'Inicio', Home], ['/tareas', 'Tareas', ListChecks], ['/ideas', 'Ideas', Lightbulb],
  ['/documentos', 'Documentos', FileText], ['/calendario', 'Calendario', CalendarDays], ['/equipo', 'Equipo', Users],
] as const

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <SessionGate><Frame><Suspense>{children}</Suspense></Frame></SessionGate>
      <Feedback />
    </>
  )
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname().replace(/\/$/, '') || '/'
  const me = useMe()
  return (
    <div className="frame">
      <aside className="side">
        <Link href="/" className="brand" aria-label="KIVII, inicio"><Logo /></Link>
        <nav aria-label="Secciones">
          {NAV.map(([href, label, Icon]) => (
            <Link key={href} href={href} aria-label={label} title={label} aria-current={path === href ? 'page' : undefined}>
              <Icon size={19} strokeWidth={1.75} /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="side-foot">
          <SaveState />
          <div className="me">
            <Avatar id={me.id} /><span className="me-name">{me.name}</span>
            <button className="icon-btn" aria-label="Salir" title="Salir" onClick={() => void signOut()}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  )
}
