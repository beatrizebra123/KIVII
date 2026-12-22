'use client'
import { useState, type FormEvent } from 'react'
import { KeyRound, Plus } from 'lucide-react'
import { update, useTable } from '@/lib/store'
import { acceso, startSession, type Tokens } from '@/lib/supabase'
import { ROLE, type Profile, type Role } from '@/lib/types'
import { AutoText, Avatar, Dialog, Field, Select } from '@/components/ui'
import { useMe } from '@/components/session'
import { toast } from '@/components/feedback'

export default function Team() {
  const me = useMe()
  const admin = me.role === 'admin'
  const people = [...useTable('profiles')].sort((a, b) => Number(b.active) - Number(a.active) || a.created_at.localeCompare(b.created_at))
  const [adding, setAdding] = useState(false)
  const [changing, setChanging] = useState<Profile | null>(null)
  return (
    <>
      <header className="page-head"><h1>Equipo</h1>
        {admin && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={16} /> Añadir persona</button>}
      </header>
      <ul className="team">
        {people.map((p) => (
          <li key={p.id} className={p.active ? '' : 'inactive'}>
            <Avatar id={p.id} />
            <div className="grow">
              {admin ? <AutoText value={p.name} required maxLength={60} aria-label="Nombre" onSave={(v) => void update('profiles', p.id, { name: v.trim() })} /> : <span>{p.name}</span>}
              {p.id === me.id && <small className="muted">Tú</small>}
            </div>
            {admin && p.id !== me.id
              ? <Select label={`Perfil de ${p.name}`} value={p.role} options={ROLE} onChange={(role: Role) => void update('profiles', p.id, { role })} />
              : <span className="muted">{ROLE[p.role]}</span>}
            {(admin || p.id === me.id) && <button className="btn" onClick={() => setChanging(p)}><KeyRound size={15} /> Contraseña</button>}
            {admin && p.id !== me.id && (
              <button className="btn quiet" onClick={() => void update('profiles', p.id, { active: !p.active })}>{p.active ? 'Desactivar' : 'Activar'}</button>
            )}
          </li>
        ))}
      </ul>
      <dl className="roles">
        <div><dt>Administración</dt><dd>Lo ve y edita todo, incluidos los documentos restringidos, y gestiona el equipo.</dd></div>
        <div><dt>Miembro</dt><dd>Crea y edita en todas las secciones. Los documentos restringidos, solo si se le da acceso.</dd></div>
        <div><dt>Solo lectura</dt><dd>Puede consultar, pero no cambiar nada.</dd></div>
      </dl>
      {adding && <AddPerson onClose={() => setAdding(false)} />}
      {changing && <ChangePassword person={changing} own={changing.id === me.id} onClose={() => setChanging(null)} />}
    </>
  )
}

function useForm(run: () => Promise<void>) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return {
    busy,
    error: error && <p className="error" role="alert">{error}</p>,
    onSubmit: async (e: FormEvent) => {
      e.preventDefault()
      setBusy(true); setError('')
      try { await run() } catch (err) { setError((err as Error).message); setBusy(false) }
    },
  }
}

function AddPerson({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('miembro')
  const [password, setPassword] = useState('')
  const { busy, error, onSubmit } = useForm(async () => {
    await acceso('crear_usuario', { name, role, password })
    onClose()
    toast(`${name.trim()} ya puede entrar con su contraseña.`)
  })
  return (
    <Dialog type="modal" title="Añadir persona" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <Field label="Nombre"><input autoFocus required maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Perfil"><Select value={role} options={ROLE} onChange={setRole} /></Field>
        <Field label="Contraseña (mínimo 10 caracteres)"><input required minLength={10} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <p className="muted small-text">Cada persona tiene la suya: es lo que la identifica al entrar. Apúntala ahora, después no se puede consultar.</p>
        {error}
        <div className="actions"><button className="btn primary" disabled={busy}>{busy ? 'Añadiendo…' : 'Añadir'}</button></div>
      </form>
    </Dialog>
  )
}

function ChangePassword({ person, own, onClose }: { person: Profile; own: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const { busy, error, onSubmit } = useForm(async () => {
    const res = await acceso<Tokens>('cambiar_contrasena', own ? { current, password } : { user_id: person.id, password })
    onClose()
    if (own) await startSession(res)
    toast('Contraseña cambiada. Las demás sesiones abiertas se cerrarán.')
  })
  return (
    <Dialog type="modal" title={own ? 'Cambiar mi contraseña' : `Contraseña de ${person.name}`} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        {own && <Field label="Contraseña actual"><input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>}
        <Field label="Contraseña nueva (mínimo 10 caracteres)"><input type={own ? 'password' : 'text'} required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error}
        <div className="actions"><button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Dialog>
  )
}
