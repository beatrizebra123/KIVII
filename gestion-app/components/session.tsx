'use client'
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { acceso, startSession, supabase, type Tokens } from '@/lib/supabase'
import { retryLoad, start, stop, useStore, useTable } from '@/lib/store'
import { clearUrls } from '@/lib/files'
import type { Profile } from '@/lib/types'

const Me = createContext<Profile | null>(null)
export function useMe(): Profile {
  const me = useContext(Me)
  if (!me) throw new Error('useMe fuera de sesión')
  return me
}

export const signOut = () => supabase.auth.signOut({ scope: 'local' })

/** Muestra la entrada, el alta por enlace o la aplicación, según la sesión. */
export function SessionGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<string | null | undefined>(undefined)
  const [link, setLink] = useState<string | null>(null)

  useEffect(() => {
    // El enlace viaja tras la almohadilla para que no quede en registros de servidores.
    const token = new URLSearchParams(location.hash.slice(1)).get('enlace')
    if (token) setLink(token)
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!user) return
    void start()
    return () => { stop(); clearUrls() }
  }, [user])

  if (user === undefined) return <Splash />
  if (link) return <LinkForm token={link} onDone={() => { history.replaceState(null, '', location.pathname); setLink(null) }} />
  if (!user) return <LoginForm />
  return <Loaded user={user}>{children}</Loaded>
}

function Splash() {
  return <div className="login"><p className="muted">Cargando…</p></div>
}

function Loaded({ user, children }: { user: string; children: ReactNode }) {
  const loaded = useStore((s) => s.loaded)
  const failed = useStore((s) => s.failed)
  const me = useTable('profiles').find((p) => p.id === user)
  if (failed) {
    return (
      <div className="login"><div className="login-box">
        <h1>No hay conexión</h1>
        <p className="muted">No se han podido cargar los datos.</p>
        <button className="btn primary" onClick={() => void retryLoad()}>Reintentar</button>
      </div></div>
    )
  }
  if (!loaded) return <Splash />
  if (!me?.active) {
    return (
      <div className="login"><div className="login-box">
        <h1>Acceso desactivado</h1>
        <p className="muted">Pide a Administración que vuelva a activarlo.</p>
        <button className="btn" onClick={() => void signOut()}>Salir</button>
      </div></div>
    )
  }
  return <Me.Provider value={me}>{children}</Me.Provider>
}

export const Logo = () => <img src="/gestionydeberes/logo.png" alt="KIVII" className="logo" />

function useSubmit(run: () => Promise<void>) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await run() } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  return { error, busy, onSubmit }
}

function LoginForm() {
  const [password, setPassword] = useState('')
  const { error, busy, onSubmit } = useSubmit(async () => startSession(await acceso<Tokens>('entrar', { password })))
  return (
    <main className="login">
      <form className="login-box" onSubmit={onSubmit}>
        <Logo />
        <h1>Gestión interna</h1>
        <label className="field"><span>Contraseña</span>
          <input type="password" autoComplete="current-password" autoFocus required value={password}
            aria-invalid={!!error} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  )
}

function LinkForm({ token, onDone }: { token: string; onDone: () => void }) {
  const [info, setInfo] = useState<{ name: string | null } | null>(null)
  const [invalid, setInvalid] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  useEffect(() => {
    acceso<{ name: string | null }>('ver_enlace', { token }).then(setInfo, (e: Error) => setInvalid(e.message))
  }, [token])
  const { error, busy, onSubmit } = useSubmit(async () => {
    if (password !== repeat) throw new Error('Las dos contraseñas no coinciden.')
    await startSession(await acceso<Tokens>('usar_enlace', { token, name, password }))
    onDone()
  })
  if (invalid) {
    return (
      <main className="login"><div className="login-box">
        <Logo /><h1>Enlace no válido</h1><p className="muted">{invalid}</p>
        <button className="btn primary" onClick={onDone}>Ir a la entrada</button>
      </div></main>
    )
  }
  if (!info) return <Splash />
  return (
    <main className="login">
      <form className="login-box" onSubmit={onSubmit}>
        <Logo />
        <h1>{info.name ? `Hola, ${info.name}` : 'Crea tu acceso'}</h1>
        <p className="muted">Elige tu contraseña. Es lo único que necesitarás para entrar.</p>
        {!info.name && (
          <label className="field"><span>Tu nombre</span>
            <input required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label className="field"><span>Contraseña (mínimo 10 caracteres)</span>
          <input type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field"><span>Repite la contraseña</span>
          <input type="password" required autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y entrar'}</button>
      </form>
    </main>
  )
}
