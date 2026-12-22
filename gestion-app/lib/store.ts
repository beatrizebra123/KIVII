'use client'
// Copia en memoria de los datos compartidos. Los cambios se ven al momento, se
// guardan en orden y cualquier cambio de otro dispositivo vuelve a leer su tabla.
import { useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { TableName, Tables } from './types'
import { toast } from '@/components/feedback'

type Data = { [K in TableName]: Tables[K][] }
type State = { data: Data; loaded: boolean; failed: boolean; saving: number; offline: boolean }

const NAMES: TableName[] = ['profiles', 'categories', 'tasks', 'subtasks', 'ideas', 'idea_links', 'comments',
  'attachments', 'folders', 'documents', 'folder_access', 'document_access', 'events']
const KEYS: Partial<Record<TableName, string[]>> = {
  folder_access: ['folder_id', 'user_id'], document_access: ['document_id', 'user_id'],
}
const PAGE = 1000

const empty = (): State => ({
  data: Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Data,
  loaded: false, failed: false, saving: 0, offline: false,
})

let state = empty()
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
const setRows = <K extends TableName>(table: K, rows: Tables[K][]) => set({ data: { ...state.data, [table]: rows } })
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const initial = empty()

export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state), () => pick(initial))
}
export const useTable = <K extends TableName>(table: K): Tables[K][] => useStore((s) => s.data[table])
export const rows = <K extends TableName>(table: K): Tables[K][] => state.data[table]

// ── Lectura ──

const pendingWrites = new Map<TableName, number>()
const stale = new Set<TableName>()
/** Sube al terminar cada cambio propio: delata las lecturas que empezaron antes. */
const finished = new Map<TableName, number>()
const latest = new Map<TableName, number>()
let generation = 0

async function load(table: TableName): Promise<void> {
  const gen = generation
  const turn = (latest.get(table) ?? 0) + 1
  latest.set(table, turn)
  const before = finished.get(table)
  const keys = KEYS[table] ?? ['id']
  const all: unknown[] = []
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select('*')
    for (const k of keys) q = q.order(k)
    const { data, error } = await q.range(from, from + PAGE - 1)
    if (error) throw error
    all.push(...data)
    if (data.length < PAGE) break
  }
  if (gen !== generation || turn !== latest.get(table)) return
  // Con cambios propios a medio guardar, esta lectura puede ser antigua: se repite al terminar.
  if (pendingWrites.get(table)) { stale.add(table); return }
  if (before !== finished.get(table)) return load(table)
  setRows(table, all as never)
}

const refresh = (table: TableName) => load(table).catch(() => { stale.add(table) })

async function loadAll() {
  const gen = generation
  try {
    await Promise.all(NAMES.map(load))
    if (gen === generation) set({ loaded: true, failed: false, offline: false })
  } catch {
    if (gen === generation) set(state.loaded ? { offline: true } : { failed: true })
  }
}

let channel: RealtimeChannel | null = null
let poll: ReturnType<typeof setInterval> | undefined
const onVisible = () => { if (document.visibilityState === 'visible') void loadAll() }
const onUnload = (e: BeforeUnloadEvent) => { if (state.saving) e.preventDefault() }

export async function start() {
  const gen = ++generation
  set(empty())
  await loadAll()
  const { data } = await supabase.auth.getSession()
  await supabase.realtime.setAuth(data.session?.access_token ?? null)
  if (gen !== generation) return
  channel = supabase.channel('cambios')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'changes' }, (p) => {
      const table = (p.new as { table_name?: TableName }).table_name
      if (!table || !NAMES.includes(table)) return
      void refresh(table)
      // Los permisos de una carpeta cambian lo que se ve de las demás tablas de documentos.
      if (table === 'folders' || table === 'folder_access' || table === 'document_access') {
        void refresh('folders'); void refresh('documents')
      }
    })
    // El servidor confirma aquí que ya escucha: se relee por si algo cambió mientras conectaba.
    .on('system', {}, (p: { status?: string }) => { if (p.status === 'ok') void loadAll() })
    .subscribe()
  poll = setInterval(onVisible, 120_000)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onVisible)
  window.addEventListener('beforeunload', onUnload)
}

export function stop() {
  generation++
  if (channel) void supabase.removeChannel(channel)
  channel = null
  clearInterval(poll)
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('online', onVisible)
  window.removeEventListener('beforeunload', onUnload)
  set(empty())
}
export const retryLoad = loadAll

// ── Escritura ──

type DbResult = { error: { code?: string; message: string } | null; status: number }
let queue: Promise<unknown> = Promise.resolve()

const MESSAGES: Record<string, string> = {
  '23503': 'No se puede borrar: todavía tiene contenido dentro.',
  '23514': 'Ese texto es demasiado largo o no es válido.',
  '42501': 'No tienes permiso para hacer este cambio.',
}

/** Guarda en orden. Si no hay conexión, espera y reintenta sin perder el cambio. */
function write(table: TableName, run: () => PromiseLike<DbResult>): Promise<boolean> {
  const gen = generation
  pendingWrites.set(table, (pendingWrites.get(table) ?? 0) + 1)
  set({ saving: state.saving + 1 })
  const job = queue.then(async () => {
    let result: DbResult
    for (;;) {
      if (gen !== generation) return false
      result = await run()
      if (!result.error || (result.status !== 0 && result.status < 500)) break
      set({ offline: true })
      await new Promise((r) => setTimeout(r, 3000))
    }
    if (state.offline) set({ offline: false })
    // 23505 en un reintento: el primer envío sí llegó.
    if (result.error && result.error.code !== '23505') {
      const { code, message } = result.error
      toast(code === 'P0001' ? message : MESSAGES[code ?? ''] ?? 'No se ha podido guardar el cambio.')
      stale.add(table)
      return false
    }
    return true
  }).finally(() => {
    const left = (pendingWrites.get(table) ?? 1) - 1
    pendingWrites.set(table, left)
    finished.set(table, (finished.get(table) ?? 0) + 1)
    if (gen === generation) set({ saving: Math.max(0, state.saving - 1) })
    if (!left && stale.delete(table)) void refresh(table)
  })
  queue = job.catch(() => {})
  return job
}

const matches = (row: object, key: object) =>
  Object.entries(key).every(([k, v]) => (row as Record<string, unknown>)[k] === v)

export function insert<K extends TableName>(table: K, row: Partial<Tables[K]>): Promise<boolean> {
  const next: Tables[K][] = [...rows(table), row as Tables[K]]
  setRows(table, next)
  return write(table, () => supabase.from(table).insert(row as never))
}

export function update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>): Promise<boolean> {
  setRows(table, rows(table).map((r): Tables[K] => (matches(r, { id }) ? { ...r, ...patch } : r)))
  return write(table, () => supabase.from(table).update(patch as never).eq('id', id))
}

export function remove<K extends TableName>(table: K, key: Partial<Tables[K]>): Promise<boolean> {
  setRows(table, state.data[table].filter((r) => !matches(r, key)))
  return write(table, () => supabase.from(table).delete().match(key as Record<string, unknown>))
}
