'use client'
import { useCallback, useEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Lock, X } from 'lucide-react'
import { useStore, useTable } from '@/lib/store'
import { useMe } from './session'

/** Panel lateral (type="drawer") o ventana centrada, sobre <dialog> nativo: foco, Esc y lector de pantalla incluidos. */
export function Dialog({ title, onClose, children, type = 'drawer', head }: {
  title: string; onClose: () => void; children: ReactNode; type?: 'drawer' | 'modal'; head?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])
  // Se cierra solo si la pulsación empieza y acaba en el fondo: así no se cierra al seleccionar texto.
  const pressed = useRef(false)
  // Al soltar el foco se guarda lo que se estuviera escribiendo.
  const close = () => { (document.activeElement as HTMLElement | null)?.blur(); onClose() }
  return (
    <dialog ref={ref} className={type} aria-label={title}
      onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); close() }}
      onPointerDown={(e) => { pressed.current = e.target === ref.current }}
      onClick={(e) => { if (pressed.current && e.target === ref.current) close() }}>
      <div className="dialog-body">
        <header className="dialog-head">
          {head ?? <h2>{title}</h2>}
          <button className="icon-btn" aria-label="Cerrar" onClick={close}><X size={18} /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

/** Texto que se guarda solo mientras se escribe. Lo que llega de fuera no pisa lo que se está editando. */
export function AutoText({ value, onSave, multiline = false, required = false, className = '', ...props }: {
  value: string; onSave: (v: string) => void; multiline?: boolean; required?: boolean
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'required'>) {
  const [draft, setDraft] = useState<string | null>(null)
  const pending = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const save = useRef(onSave)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { save.current = onSave })

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    const text = pending.current
    pending.current = null
    if (text !== null && !(required && !text.trim())) save.current(text)
  }, [required])

  useEffect(() => {
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush() }
  }, [flush])

  const shown = draft ?? value
  const fit = useCallback(() => {
    const el = box.current
    if (!el?.offsetWidth) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [])
  useEffect(fit, [shown, fit])
  // Al abrirse el panel o cambiar el ancho, el texto ocupa otras líneas.
  useEffect(() => {
    let width = 0
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width !== width) { width = entry.contentRect.width; requestAnimationFrame(fit) }
    })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [fit])

  return (
    <textarea {...props} ref={box} rows={multiline ? 3 : 1} className={`auto ${className}`} value={shown}
      onChange={(e) => {
        const text = multiline ? e.target.value : e.target.value.replace(/\n/g, ' ')
        setDraft(text)
        pending.current = text
        clearTimeout(timer.current)
        timer.current = setTimeout(flush, 600)
      }}
      onKeyDown={(e) => { if (!multiline && e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
      onBlur={() => { flush(); setDraft(null) }} />
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export function Select<T extends string>({ value, options, onChange, disabled, label }: {
  value: T; options: Record<T, string> | [T, string][]; onChange: (v: T) => void; disabled?: boolean; label?: string
}) {
  const list = Array.isArray(options) ? options : (Object.entries(options) as [T, string][])
  return (
    <select value={value} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value as T)}>
      {list.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  )
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: [T, string][]; onChange: (v: T) => void; label: string
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  )
}

export function useName() {
  const profiles = useTable('profiles')
  return (id: string | null | undefined) => profiles.find((p) => p.id === id)?.name ?? ''
}

export function Avatar({ id }: { id: string | null }) {
  const name = useName()(id)
  if (!name) return null
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return <span className="avatar" title={name} aria-label={name}>{initials}</span>
}

export function PersonSelect({ value, onChange, disabled }: {
  value: string | null; onChange: (v: string | null) => void; disabled?: boolean
}) {
  const people = useTable('profiles').filter((p) => p.active || p.id === value)
  return (
    <Select value={value ?? ''} disabled={disabled} onChange={(v) => onChange(v || null)}
      options={[['', 'Sin asignar'], ...people.map((p): [string, string] => [p.id, p.name])]} />
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

/** Elemento abierto, guardado en la dirección (?abrir=id) para poder enlazarlo y volver atrás. */
export function useOpen(): [string | null, (id: string | null) => void] {
  const router = useRouter()
  const path = usePathname()
  const id = useSearchParams().get('abrir')
  return [id, (next) => router.push(next ? `${path}?abrir=${next}` : path, { scroll: false })]
}

/** Zona que acepta archivos arrastrados desde el ordenador. */
export function useFileDrop(onFiles: (files: File[]) => void, enabled = true) {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const hasFiles = (e: React.DragEvent) => enabled && e.dataTransfer.types.includes('Files')
  return {
    over,
    props: {
      onDragEnter: (e: React.DragEvent) => { if (hasFiles(e)) { e.preventDefault(); depth.current++; setOver(true) } },
      onDragOver: (e: React.DragEvent) => { if (hasFiles(e)) e.preventDefault() },
      onDragLeave: (e: React.DragEvent) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setOver(false) } },
      onDrop: (e: React.DragEvent) => {
        if (!hasFiles(e)) return
        e.preventDefault(); e.stopPropagation()
        depth.current = 0
        setOver(false)
        onFiles([...e.dataTransfer.files])
      },
    },
  }
}

/** Botón que abre el selector de archivos. */
export function FileButton({ onFiles, children, className = 'btn', accept }: {
  onFiles: (files: File[]) => void; children: ReactNode; className?: string; accept?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>{children}</button>
      <input ref={input} type="file" multiple hidden accept={accept}
        onChange={(e) => { if (e.target.files?.length) onFiles([...e.target.files]); e.target.value = '' }} />
    </>
  )
}

/** Quién puede ver una carpeta o un documento. */
export function AccessPicker({ restricted, people, owner, onRestricted, onToggle, disabled }: {
  restricted: boolean; people: string[]; owner: string; disabled?: boolean
  onRestricted: (v: boolean) => void; onToggle: (id: string, on: boolean) => void
}) {
  const profiles = useTable('profiles')
  const others = profiles.filter((p) => p.active && p.role !== 'admin' && p.id !== owner)
  return (
    <fieldset className="access" disabled={disabled}>
      <legend><Lock size={14} /> Quién puede verlo</legend>
      <label className="check"><input type="radio" checked={!restricted} onChange={() => onRestricted(false)} /> Todo el equipo</label>
      <label className="check"><input type="radio" checked={restricted} onChange={() => onRestricted(true)} /> Solo las personas elegidas</label>
      {restricted && (
        <div className="access-people">
          {others.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={people.includes(p.id)} onChange={(e) => onToggle(p.id, e.target.checked)} /> {p.name}
            </label>
          ))}
          <p className="muted small-text">Quien lo ha subido y Administración siempre tienen acceso.</p>
        </div>
      )}
    </fieldset>
  )
}

export function useCanEdit() {
  const { role } = useMe()
  return role !== 'lector'
}

export function SaveState() {
  const saving = useStore((s) => s.saving)
  const offline = useStore((s) => s.offline)
  return (
    <span className={`save-state ${offline ? 'off' : ''}`} role="status">
      {offline ? 'Sin conexión, reintentando' : saving ? 'Guardando…' : 'Todo guardado'}
    </span>
  )
}
