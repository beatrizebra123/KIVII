'use client'
import { useEffect, useRef, useState } from 'react'

// Avisos breves y confirmaciones, disponibles desde cualquier sitio.
let pushToast: (text: string) => void = () => {}
let ask: (q: Question) => void = () => {}
type Question = { title: string; detail?: string; action: string; resolve: (ok: boolean) => void }

export const toast = (text: string) => pushToast(text)
export const confirmar = (title: string, detail?: string, action = 'Eliminar') =>
  new Promise<boolean>((resolve) => ask({ title, detail, action, resolve }))

export function Feedback() {
  const [text, setText] = useState('')
  const [question, setQuestion] = useState<Question | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    pushToast = (t) => {
      setText(t)
      // Se vuelve a abrir para quedar por encima de cualquier panel.
      if (box.current?.matches(':popover-open')) box.current.hidePopover()
      box.current?.showPopover()
      clearTimeout(timer)
      timer = setTimeout(() => { if (box.current?.matches(':popover-open')) box.current.hidePopover() }, 5000)
    }
    ask = setQuestion
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => { if (question) dialog.current?.showModal() }, [question])
  const answer = (ok: boolean) => {
    question?.resolve(ok)
    setQuestion(null)
    dialog.current?.close()
  }

  return (
    <>
      <div ref={box} popover="manual" className="toast" role="status">{text}</div>
      <dialog ref={dialog} className="modal small" onCancel={(e) => { e.preventDefault(); e.stopPropagation(); answer(false) }}>
        {question && (
          <>
            <h2>{question.title}</h2>
            {question.detail && <p className="muted">{question.detail}</p>}
            <div className="actions">
              <button className="btn" onClick={() => answer(false)}>Cancelar</button>
              <button className="btn dark" onClick={() => answer(true)}>{question.action}</button>
            </div>
          </>
        )}
      </dialog>
    </>
  )
}
