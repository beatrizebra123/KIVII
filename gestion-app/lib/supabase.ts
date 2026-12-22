import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')

export const supabase = createClient(url, key, { auth: { storageKey: 'kivii-gestion', detectSessionInUrl: false } })

export type Tokens = { access_token: string; refresh_token: string }

/** Llama a la Edge Function «acceso». Lanza un Error con un mensaje ya redactado para la persona. */
export async function acceso<T = unknown>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${url}/functions/v1/acceso`, {
      method: 'POST',
      headers: {
        apikey: key!,
        'Content-Type': 'application/json',
        ...(data.session && { Authorization: `Bearer ${data.session.access_token}` }),
      },
      body: JSON.stringify({ action, ...body }),
    })
  } catch {
    throw new Error('Sin conexión. Revisa internet y vuelve a probar.')
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'No se ha podido completar. Inténtalo de nuevo.')
  return json as T
}

export async function startSession(tokens: Tokens) {
  const { error } = await supabase.auth.setSession(tokens)
  if (error) throw new Error('No se ha podido iniciar la sesión. Inténtalo de nuevo.')
}
