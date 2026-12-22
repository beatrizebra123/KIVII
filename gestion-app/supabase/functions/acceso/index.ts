// Acceso solo con contraseña. La contraseña identifica a la persona y la función
// devuelve una sesión normal de Supabase Auth, así que RLS funciona como siempre.
import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL')!
const key = (json: string, legacy: string) => {
  const all = Deno.env.get(json)
  if (all) {
    const keys = JSON.parse(all)
    const first = keys.default ?? Object.values(keys)[0]
    if (first) return first as string
  }
  return Deno.env.get(legacy)!
}
const options = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), options)
const visitor = () => createClient(url, key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), options)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

class Problem extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

const ok = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error
  return r.data
}

const sha256 = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map((b) => b.toString(16).padStart(2, '0')).join('')

function checkPassword(value: unknown): string {
  const p = typeof value === 'string' ? value : ''
  if (p.length < 6) throw new Problem('La contraseña debe tener al menos 6 caracteres.')
  if (new TextEncoder().encode(p).length > 72) throw new Problem('La contraseña es demasiado larga.')
  return p
}

function checkName(value: unknown): string {
  const n = typeof value === 'string' ? value.trim() : ''
  if (!n || n.length > 60) throw new Problem('Escribe un nombre de hasta 60 caracteres.')
  return n
}

async function match(password: string, all = false) {
  const rows = ok(await admin.rpc('srv_match_password', { p_password: password, p_all: all })) as
    { user_id: string; email: string }[]
  return rows[0]
}

async function limit(ip: string) {
  if (!ok(await admin.rpc('srv_register_attempt', { p_ip: ip }))) {
    throw new Problem('Demasiados intentos. Espera unos minutos y vuelve a probar.', 429)
  }
}

async function session(email: string, password: string) {
  const { data, error } = await visitor().auth.signInWithPassword({ email, password })
  if (error || !data.session) throw error ?? new Error('Sin sesión')
  return { access_token: data.session.access_token, refresh_token: data.session.refresh_token }
}

async function ensureFree(password: string, exceptUser?: string) {
  const owner = await match(password, true)
  if (owner && owner.user_id !== exceptUser) throw new Problem('Esa contraseña ya la usa otra persona. Como se entra sin usuario, cada persona necesita una distinta.')
}

async function createUser(name: string, role: string, password: string) {
  await ensureFree(password)
  const email = `${crypto.randomUUID()}@gestion.invalid`
  const { user } = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true }))
  const { error } = await admin.from('profiles').insert({ id: user!.id, name, role })
  if (error) {
    await admin.auth.admin.deleteUser(user!.id)
    throw error
  }
  return { id: user!.id, email }
}

async function setPassword(id: string, password: string) {
  await ensureFree(password, id)
  const { user } = ok(await admin.auth.admin.updateUserById(id, { password }))
  ok(await admin.rpc('srv_close_sessions', { p_user: id }))
  return user!.email!
}

async function caller(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '')
  const { data } = await visitor().auth.getUser(token)
  if (!data.user) throw new Problem('Vuelve a entrar para continuar.', 401)
  const me = ok(await admin.from('profiles').select('id, role, active').eq('id', data.user.id).maybeSingle())
  if (!me?.active) throw new Problem('Tu acceso está desactivado.', 403)
  return { ...me, email: data.user.email! }
}

async function handle(req: Request) {
  const body = await req.json().catch(() => ({}))
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'desconocida'

  switch (body.action) {
    case 'entrar': {
      const password = typeof body.password === 'string' ? body.password : ''
      if (!password) throw new Problem('Escribe tu contraseña.')
      await limit(ip)
      const found = new TextEncoder().encode(password).length <= 72 ? await match(password) : undefined
      if (!found) throw new Problem('Contraseña incorrecta.', 401)
      const s = await session(found.email, password)
      ok(await admin.rpc('srv_clear_attempts', { p_ip: ip }))
      return s
    }

    case 'ver_enlace':
    case 'usar_enlace': {
      await limit(ip)
      const hash = await sha256(String(body.token ?? ''))
      const [link] = ok(await admin.rpc('srv_check_link', { p_hash: hash })) as { user_id: string | null; name: string | null }[]
      if (!link) throw new Problem('Este enlace ya se ha usado o ha caducado.', 404)
      if (body.action === 'ver_enlace') return { name: link.name }

      const password = checkPassword(body.password)
      const name = link.user_id ? '' : checkName(body.name)
      await ensureFree(password, link.user_id ?? undefined)
      if (!ok(await admin.rpc('srv_use_link', { p_hash: hash }))) {
        throw new Problem('Este enlace ya se ha usado o ha caducado.', 404)
      }
      const email = link.user_id
        ? await setPassword(link.user_id, password)
        : (await createUser(name, 'admin', password)).email
      return await session(email, password)
    }

    case 'crear_usuario': {
      const me = await caller(req)
      if (me.role !== 'admin') throw new Problem('Solo una persona administradora puede añadir usuarios.', 403)
      if (!['admin', 'miembro', 'lector'].includes(body.role)) throw new Problem('Perfil no válido.')
      const { id } = await createUser(checkName(body.name), body.role, checkPassword(body.password))
      return { id }
    }

    case 'cambiar_contrasena': {
      const me = await caller(req)
      const password = checkPassword(body.password)
      const target = typeof body.user_id === 'string' ? body.user_id : me.id
      if (target !== me.id) {
        if (me.role !== 'admin') throw new Problem('Solo una persona administradora puede cambiar otras contraseñas.', 403)
        await setPassword(target, password)
        return { ok: true }
      }
      await limit(ip)
      const current = typeof body.current === 'string' && body.current ? await match(body.current) : undefined
      if (current?.user_id !== me.id) throw new Problem('Tu contraseña actual no es correcta.', 401)
      return await session(await setPassword(me.id, password), password)
    }
  }
  throw new Problem('Acción desconocida.')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  try {
    return Response.json(await handle(req), { headers: cors })
  } catch (e) {
    if (e instanceof Problem) return Response.json({ error: e.message }, { status: e.status, headers: cors })
    if ((e as { code?: string })?.code === 'weak_password') {
      return Response.json({ error: 'Supabase no acepta esa contraseña por ser demasiado corta o sencilla. Prueba con otra.' }, { status: 400, headers: cors })
    }
    console.error(e)
    return Response.json({ error: 'No se ha podido completar. Inténtalo de nuevo.' }, { status: 500, headers: cors })
  }
})
