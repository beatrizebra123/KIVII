'use client'
import { Check } from 'lucide-react'

export const COLORS = ['#CCFF00', '#311A16', '#FFB74A', '#FF7A59', '#F5A3C7', '#8AB6FF', '#7ED6B2', '#D9D2CC']
/** Color de una tarea mientras no se elige otro. Es también el valor por defecto en la base de datos. */
export const NEUTRAL = '#D9D2CC'

/** Texto legible sobre cualquier color elegido. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.24 ? '#311A16' : '#FFFFFF'
}

export const Dot = ({ color }: { color: string }) => <i className="dot" style={{ background: color }} />

export function ColorPicker({ value, onChange, disabled }: { value: string; onChange: (c: string) => void; disabled?: boolean }) {
  return (
    <fieldset className="colors" disabled={disabled}>
      <legend>Color</legend>
      {COLORS.map((c) => (
        <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={value.toUpperCase() === c} style={{ background: c, color: inkOn(c) }} onClick={() => onChange(c)}>
          {value.toUpperCase() === c && <Check size={14} strokeWidth={3} />}
        </button>
      ))}
      <label className="custom-color">Otro <input type="color" value={value} onChange={(e) => onChange(e.target.value)} /></label>
    </fieldset>
  )
}
