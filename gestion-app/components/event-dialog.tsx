'use client'
import { useState } from 'react'
import { Check, Trash2 } from 'lucide-react'
import { insert, remove, update } from '@/lib/store'
import { EVENT_KIND, type CalEvent } from '@/lib/types'
import { AutoText, Dialog, Field, PersonSelect, Select, useCanEdit } from './ui'
import { useMe } from './session'
import { confirmar } from './feedback'

export const COLORS = ['#CCFF00', '#311A16', '#FFB74A', '#FF7A59', '#F5A3C7', '#8AB6FF', '#7ED6B2', '#D9D2CC']

/** Texto legible sobre cualquier color elegido. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.24 ? '#311A16' : '#FFFFFF'
}

const blank = (date: string, me: string): CalEvent => {
  const now = new Date().toISOString()
  return { id: crypto.randomUUID(), title: '', description: '', kind: 'objetivo', date, time: null, color: COLORS[0], assignee: null, completed: false, created_by: me, created_at: now, updated_at: now }
}

/** Crear (con botón) o editar (se guarda solo). */
export function EventDialog({ event, date, onClose }: { event?: CalEvent; date?: string; onClose: () => void }) {
  const me = useMe()
  const canEdit = useCanEdit()
  const [draft, setDraft] = useState(() => blank(date ?? '', me.id))
  const e = event ?? draft
  const set = (patch: Partial<CalEvent>) => (event ? void update('events', event.id, patch) : setDraft((d) => ({ ...d, ...patch })))
  const create = () => {
    if (!draft.title.trim() || !draft.date) return
    void insert('events', { ...draft, title: draft.title.trim() })
    onClose()
  }
  const del = async () => {
    if (await confirmar(`¿Eliminar «${e.title}»?`)) { onClose(); void remove('events', { id: e.id }) }
  }
  return (
    <Dialog type="modal" title={event ? EVENT_KIND[e.kind] : 'Nuevo en el calendario'} onClose={onClose}>
      <form className="stack" onSubmit={(ev) => { ev.preventDefault(); if (!event) create() }}>
        {event
          ? <AutoText className="title-input" value={e.title} required maxLength={300} readOnly={!canEdit} aria-label="Título" onSave={(v) => set({ title: v.trim() })} />
          : <input className="title-input" autoFocus required maxLength={300} placeholder="Título" aria-label="Título" value={e.title} onChange={(ev) => set({ title: ev.target.value })} />}
        {event
          ? <AutoText multiline value={e.description} readOnly={!canEdit} placeholder="Descripción" aria-label="Descripción" onSave={(description) => set({ description })} />
          : <textarea rows={3} placeholder="Descripción" aria-label="Descripción" value={e.description} onChange={(ev) => set({ description: ev.target.value })} />}
        <div className="fields">
          <Field label="Tipo"><Select value={e.kind} options={EVENT_KIND} disabled={!canEdit} onChange={(kind) => set({ kind })} /></Field>
          <Field label="Responsable"><PersonSelect value={e.assignee} disabled={!canEdit} onChange={(assignee) => set({ assignee })} /></Field>
          <Field label="Fecha"><input type="date" required value={e.date} disabled={!canEdit} onChange={(ev) => { if (ev.target.value || !event) set({ date: ev.target.value }) }} /></Field>
          <Field label="Hora (opcional)"><input type="time" value={e.time?.slice(0, 5) ?? ''} disabled={!canEdit} onChange={(ev) => set({ time: ev.target.value || null })} /></Field>
        </div>
        <fieldset className="colors" disabled={!canEdit}>
          <legend>Color</legend>
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={e.color.toUpperCase() === c} style={{ background: c, color: inkOn(c) }} onClick={() => set({ color: c })}>
              {e.color.toUpperCase() === c && <Check size={14} strokeWidth={3} />}
            </button>
          ))}
          <label className="custom-color">Otro <input type="color" value={e.color} onChange={(ev) => set({ color: ev.target.value })} /></label>
        </fieldset>
        {event && (
          <label className="check"><input type="checkbox" checked={e.completed} disabled={!canEdit} onChange={(ev) => set({ completed: ev.target.checked })} /> Completado</label>
        )}
        {canEdit && (
          <div className="actions">
            {event ? <button type="button" className="btn quiet" onClick={() => void del()}><Trash2 size={15} /> Eliminar</button>
              : <button className="btn primary">Crear</button>}
          </div>
        )}
      </form>
    </Dialog>
  )
}
