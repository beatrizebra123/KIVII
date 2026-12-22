'use client'
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { insert, remove } from './store'
import type { Attachment, FileInfo } from './types'
import { toast } from '@/components/feedback'
import { confirmar } from '@/components/feedback'

export const BUCKET = 'archivos'
export const MAX_MB = 50

export type FileKind = 'image' | 'video' | 'audio' | 'pdf' | 'word' | 'excel' | 'text' | 'other'

export function fileKind({ name, mime }: Pick<FileInfo, 'name' | 'mime'>): FileKind {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp'].includes(ext)) return 'image'
  if (['mp4', 'webm', 'mov', 'm4v'].includes(ext)) return 'video'
  if (['mp3', 'wav', 'm4a', 'ogg'].includes(ext)) return 'audio'
  if (ext === 'pdf') return 'pdf'
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'word'
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return 'excel'
  if (['txt', 'md', 'json', 'log', 'xml', 'yml', 'yaml'].includes(ext)) return 'text'
  if (/^image\/(jpeg|png|gif|webp|avif)$/.test(mime)) return 'image'
  if (/^video\/(mp4|webm)$/.test(mime)) return 'video'
  if (mime === 'application/pdf') return 'pdf'
  return 'other'
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${Math.round(kb)} KB`
  return `${(kb / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`
}

/** Sube un archivo al almacenamiento privado. Devuelve null (y avisa) si no se puede. */
export async function upload(prefix: string, file: File): Promise<FileInfo | null> {
  if (file.size > MAX_MB * 1024 * 1024) {
    toast(`«${file.name}» pesa ${formatSize(file.size)}. El máximo es ${MAX_MB} MB.`)
    return null
  }
  // Supabase solo admite rutas sin acentos ni símbolos; el nombre original se guarda aparte.
  const ext = /\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1].toLowerCase()
  const path = `${prefix}/${crypto.randomUUID()}${ext ? `.${ext}` : ''}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || 'application/octet-stream', cacheControl: '3600',
  })
  if (error) {
    toast(`No se ha podido subir «${file.name}».`)
    return null
  }
  return { path, name: file.name.slice(0, 255), mime: file.type, size: file.size }
}

export async function removeFiles(paths: string[]): Promise<boolean> {
  if (!paths.length) return true
  const { error } = await supabase.storage.from(BUCKET).remove(paths)
  if (error) toast('No se han podido borrar los archivos. Inténtalo de nuevo.')
  return !error
}

export type Owner = { task_id: string } | { idea_id: string }

export async function attach(owner: Owner, files: File[], me: string) {
  const prefix = 'task_id' in owner ? `tareas/${owner.task_id}` : `ideas/${owner.idea_id}`
  await Promise.all(files.map(async (file) => {
    const info = await upload(prefix, file)
    if (!info) return
    const saved = await insert('attachments', {
      id: crypto.randomUUID(), task_id: null, idea_id: null, ...owner, ...info,
      created_by: me, created_at: new Date().toISOString(),
    })
    if (!saved) await supabase.storage.from(BUCKET).remove([info.path])
  }))
}

export async function detach(a: Attachment) {
  if (!(await confirmar(`¿Eliminar «${a.name}»?`, 'Se borrará para todo el equipo.'))) return
  if (await removeFiles([a.path])) await remove('attachments', { id: a.id })
}

// ── Enlaces temporales a archivos privados ──

const TTL = 3600
const cache = new Map<string, { url: string; until: number }>()
let batch: Map<string, ((url: string | null) => void)[]> | null = null

export function clearUrls() { cache.clear() }

export function signedUrl(path: string): Promise<string | null> {
  const hit = cache.get(path)
  if (hit && hit.until > Date.now()) return Promise.resolve(hit.url)
  return new Promise((resolve) => {
    if (!batch) {
      batch = new Map()
      setTimeout(async () => {
        const jobs = batch!
        batch = null
        const { data } = await supabase.storage.from(BUCKET).createSignedUrls([...jobs.keys()], TTL)
        const urls = new Map(data?.map((d) => [d.path, d.signedUrl]))
        for (const [p, waiting] of jobs) {
          const url = urls.get(p) || null
          if (url) cache.set(p, { url, until: Date.now() + (TTL - 600) * 1000 })
          waiting.forEach((r) => r(url))
        }
      }, 10)
    }
    batch.set(path, [...(batch.get(path) ?? []), resolve])
  })
}

export function useSignedUrl(path: string | null | undefined) {
  const [state, setState] = useState<{ path?: string; url: string | null; failed: boolean }>({ url: null, failed: false })
  useEffect(() => {
    if (!path) return
    let alive = true
    signedUrl(path).then((url) => { if (alive) setState({ path, url, failed: !url }) })
    return () => { alive = false }
  }, [path])
  return state.path === path ? state : { url: null, failed: false }
}

export async function download(file: FileInfo) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.path, 60, { download: file.name })
  if (error) { toast('No se ha podido descargar el archivo.'); return }
  const a = document.createElement('a')
  a.href = data.signedUrl
  a.click()
}
