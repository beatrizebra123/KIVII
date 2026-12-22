import type { NextConfig } from 'next'

// La app es estática: toda la seguridad vive en Supabase (RLS y Edge Function).
// Así se puede publicar igual en Vercel o dentro de kiviiapp.com/gestionydeberes.
const config: NextConfig = {
  output: 'export',
  basePath: '/gestionydeberes',
  trailingSlash: true,
  images: { unoptimized: true },
}

export default config
