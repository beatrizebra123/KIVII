import { differenceInCalendarDays, format, formatDistanceToNow, parseISO } from 'date-fns'
import { es } from 'date-fns/locale'

export const iso = (d: Date) => format(d, 'yyyy-MM-dd')
export const today = () => iso(new Date())
export const day = (s: string) => parseISO(s)
export const fmt = (d: Date | string, pattern: string) => format(typeof d === 'string' ? parseISO(d) : d, pattern, { locale: es })
export const ago = (s: string) => formatDistanceToNow(parseISO(s), { locale: es, addSuffix: true })
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function dueLabel(date: string): string {
  const n = differenceInCalendarDays(parseISO(date), new Date())
  if (n === 0) return 'Hoy'
  if (n === 1) return 'Mañana'
  if (n === -1) return 'Ayer'
  return fmt(date, new Date().getFullYear() === parseISO(date).getFullYear() ? 'd MMM' : 'd MMM yyyy')
}
