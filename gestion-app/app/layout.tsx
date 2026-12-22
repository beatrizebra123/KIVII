import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/montserrat'
import './globals.css'
import { Shell } from '@/components/shell'

export const metadata: Metadata = { title: 'KIVII · Gestión', robots: { index: false, follow: false } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#ffffff' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es"><body><Shell>{children}</Shell></body></html>
}
