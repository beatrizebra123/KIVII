'use client'
import { useState } from 'react'
import { Send, Trash2 } from 'lucide-react'
import { insert, remove, useTable } from '@/lib/store'
import { ago } from '@/lib/dates'
import type { Owner } from '@/lib/files'
import type { Comment } from '@/lib/types'
import { Avatar, useCanEdit, useName } from './ui'
import { useMe } from './session'
import { confirmar } from './feedback'

export function Comments({ owner }: { owner: Owner }) {
  const me = useMe()
  const canEdit = useCanEdit()
  const name = useName()
  const [text, setText] = useState('')
  const list = useTable('comments')
    .filter((c) => ('task_id' in owner ? c.task_id === owner.task_id : c.idea_id === owner.idea_id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  const send = () => {
    const body = text.trim()
    if (!body) return
    setText('')
    void insert('comments', {
      id: crypto.randomUUID(), task_id: null, idea_id: null, ...owner, body, created_by: me.id, created_at: new Date().toISOString(),
    })
  }
  const del = async (c: Comment) => { if (await confirmar('¿Eliminar este comentario?')) void remove('comments', { id: c.id }) }
  return (
    <section className="block">
      <h3>Comentarios</h3>
      <ul className="comments">
        {list.map((c) => (
          <li key={c.id}>
            <Avatar id={c.created_by} />
            <div>
              <p className="comment-meta"><strong>{name(c.created_by)}</strong> <span>{ago(c.created_at)}</span>
                {canEdit && (c.created_by === me.id || me.role === 'admin') && (
                  <button className="icon-btn" aria-label="Eliminar comentario" onClick={() => void del(c)}><Trash2 size={13} /></button>
                )}
              </p>
              <p className="comment-body">{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="comment-form">
          <textarea rows={2} maxLength={5000} placeholder="Escribe un comentario" aria-label="Escribe un comentario" value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
          <button className="icon-btn send" aria-label="Enviar comentario" disabled={!text.trim()} onClick={send}><Send size={16} /></button>
        </div>
      )}
    </section>
  )
}
