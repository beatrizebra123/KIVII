// Prueba el acceso y los permisos contra un Supabase LOCAL (npx supabase start).
// Uso: node tests/permisos.mjs <enlace de alta>
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

const url = 'http://127.0.0.1:54321'
const key = process.env.KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'
const mk = () => createClient(url, key, { auth: { persistSession: false } })
const call = async (body, token) => {
  const r = await fetch(`${url}/functions/v1/acceso`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  })
  return { status: r.status, ...(await r.json()) }
}
const as = async (s) => { const c = mk(); const r = await c.auth.setSession(s); assert.ifError(r.error); c.token = s.access_token; c.uid = r.data.user.id; return c }
let n = 0
const t = async (name, fn) => { await fn(); n++; console.log('✓', name) }
const none = (r) => assert.ok(r.error || !r.data?.length, 'debería estar bloqueado')
const good = (r) => { assert.ifError(r.error); return r.data }

const [token] = process.argv.slice(2)
const PW = { bea: 'manzana-Roja-77', dev: 'tornillo-Azul-88', lector: 'ventana-Gris-99' }
let bea, dev, lector

await t('contraseña de menos de 6 caracteres rechazada', async () => assert.equal((await call({ action: 'usar_enlace', token, name: 'Bea', password: 'kivii' })).status, 400))
await t('el enlace crea la cuenta admin y no se reutiliza', async () => {
  bea = await as(await call({ action: 'usar_enlace', token, name: 'Bea', password: PW.bea }))
  assert.equal((await call({ action: 'usar_enlace', token, name: 'X', password: PW.dev })).status, 404)
})
await t('admin crea usuarios; contraseña repetida rechazada', async () => {
  assert.equal((await call({ action: 'crear_usuario', name: 'Dup', role: 'miembro', password: PW.bea }, bea.token)).status, 400)
  assert.ok((await call({ action: 'crear_usuario', name: 'Dev', role: 'miembro', password: PW.dev }, bea.token)).id)
  const facil = await call({ action: 'crear_usuario', name: 'Fácil', role: 'lector', password: '123456' }, bea.token)
  assert.ok(facil.id)
  assert.ok((await call({ action: 'entrar', password: '123456' })).access_token)
  assert.ok((await call({ action: 'cambiar_contrasena', user_id: facil.id, password: 'kivii1' }, bea.token)).ok)
  assert.ok((await call({ action: 'entrar', password: 'kivii1' })).access_token)
  assert.ok((await call({ action: 'crear_usuario', name: 'Lector', role: 'lector', password: PW.lector }, bea.token)).id)
})
await t('entrar solo con contraseña', async () => {
  dev = await as(await call({ action: 'entrar', password: PW.dev }))
  lector = await as(await call({ action: 'entrar', password: PW.lector }))
  assert.notEqual(dev.uid, bea.uid)
  assert.equal((await call({ action: 'entrar', password: 'no-es-esta-1' })).status, 401)
})
await t('un miembro no puede crear usuarios ni cambiar perfiles', async () => {
  assert.equal((await call({ action: 'crear_usuario', name: 'Z', role: 'admin', password: 'otra-Clave-55x' }, dev.token)).status, 403)
  assert.equal((await call({ action: 'cambiar_contrasena', user_id: bea.uid, password: 'otra-Clave-55x' }, dev.token)).status, 403)
  none(await dev.from('profiles').update({ role: 'admin' }).eq('id', dev.uid).select())
})
await t('sin sesión no se ve nada ni se llama a funciones internas', async () => {
  const anon = mk()
  for (const x of ['tasks', 'ideas', 'documents', 'profiles', 'changes']) none(await anon.from(x).select())
  none(await anon.rpc('srv_match_password', { p_password: PW.bea }))
  none(await dev.rpc('srv_match_password', { p_password: PW.bea }))
  assert.equal((await call({ action: 'crear_usuario', name: 'Z', role: 'admin', password: 'otra-Clave-55x' })).status, 401)
})
await t('un registro externo sin perfil no ve nada', async () => {
  const c = mk(); const r = await c.auth.signUp({ email: 'intruso@example.com', password: 'intruso-largo-1' })
  if (!r.error) none(await c.from('tasks').select())
})
let task
await t('tareas: crear, completar, reabrir; no se falsifica autoría', async () => {
  task = good(await dev.from('tasks').insert({ title: 'T', assignee: bea.uid }).select().single())
  assert.ok(good(await bea.from('tasks').update({ status: 'completada', created_by: bea.uid }).eq('id', task.id).select().single()).completed_at)
  const r = good(await bea.from('tasks').update({ status: 'en_progreso' }).eq('id', task.id).select().single())
  assert.equal(r.completed_at, null); assert.equal(r.created_by, dev.uid)
  none(await dev.from('tasks').insert({ title: 'X', created_by: bea.uid }).select())
})
await t('lector ve pero no edita', async () => {
  assert.equal(good(await lector.from('tasks').select()).length, 1)
  none(await lector.from('tasks').insert({ title: 'X' }).select())
  none(await lector.from('tasks').update({ title: 'X' }).eq('id', task.id).select())
  none(await lector.from('tasks').delete().eq('id', task.id).select())
  assert.ok((await lector.storage.from('archivos').upload(`tareas/${task.id}/x.txt`, new Blob(['x']))).error)
})
await t('comentarios: solo se editan los propios', async () => {
  const c = good(await dev.from('comments').insert({ task_id: task.id, body: 'hola' }).select().single())
  none(await bea.from('comments').update({ body: 'x' }).eq('id', c.id).select())
  assert.equal(good(await dev.from('comments').update({ body: 'ok' }).eq('id', c.id).select()).length, 1)
})
const up = async (c, path, row = {}) => {
  good(await c.storage.from('archivos').upload(path, new Blob(['secreto'], { type: 'text/plain' })))
  return good(await c.from('documents').insert({ path, name: 'a.txt', ...row }).select().single())
}
await t('documento restringido: invisible hasta dar acceso, también el archivo', async () => {
  const d = await up(bea, 'documentos/legal1.txt', { restricted: true, category: 'legal' })
  assert.equal(good(await dev.from('documents').select()).length, 0)
  assert.ok((await dev.storage.from('archivos').createSignedUrl(d.path, 60)).error)
  assert.ok((await dev.storage.from('archivos').download(d.path)).error)
  assert.equal(good(await dev.storage.from('archivos').list('documentos')).length, 0)
  await dev.storage.from('archivos').remove([d.path])
  assert.ok(good(await bea.storage.from('archivos').download(d.path)))
  none(await dev.from('documents').insert({ path: d.path, name: 'robo' }).select())
  none(await dev.from('document_access').insert({ document_id: d.id, user_id: dev.uid }).select())
  good(await bea.from('document_access').insert({ document_id: d.id, user_id: dev.uid }))
  assert.ok(good(await dev.storage.from('archivos').createSignedUrl(d.path, 60)).signedUrl)
  assert.ok((await dev.from('documents').update({ restricted: false }).eq('id', d.id)).error)
  assert.equal(good(await lector.from('documents').select()).length, 0)
  good(await bea.from('document_access').delete().eq('document_id', d.id))
  assert.equal(good(await dev.from('documents').select()).length, 0)
})
await t('carpeta restringida oculta subcarpetas y documentos; sin ciclos', async () => {
  const f = good(await bea.from('folders').insert({ name: 'Legal', restricted: true }).select().single())
  const s = good(await bea.from('folders').insert({ name: 'Sub', parent_id: f.id }).select().single())
  const d = await up(bea, 'documentos/enlegal.txt', { folder_id: s.id })
  assert.equal(good(await dev.from('folders').select()).length, 0)
  assert.equal(good(await dev.from('documents').select()).length, 0)
  none(await dev.from('folders').insert({ name: 'x', parent_id: s.id }).select())
  assert.ok((await bea.from('folders').update({ parent_id: s.id }).eq('id', f.id)).error)
  assert.ok((await bea.from('folders').delete().eq('id', f.id)).error, 'carpeta con contenido')
  good(await bea.from('folder_access').insert({ folder_id: f.id, user_id: dev.uid }))
  assert.equal(good(await dev.from('folders').select()).length, 2)
  assert.equal(good(await dev.from('documents').select()).length, 1)
  assert.ok(good(await dev.storage.from('archivos').download(d.path)))
  // Un miembro sí puede restringir lo suyo, y conserva el acceso.
  const own = good(await dev.from('folders').insert({ name: 'Mía', restricted: true }).select().single())
  assert.equal(good(await dev.from('folders').update({ restricted: false }).eq('id', own.id).select()).length, 1)
})
await t('adjuntos: la ruta tiene que ser la de su tarea', async () =>
  none(await dev.from('attachments').insert({ task_id: task.id, path: 'documentos/legal1.txt', name: 'x' }).select()))
await t('tiempo real: el otro dispositivo recibe el aviso', async () => {
  await dev.realtime.setAuth(dev.token)
  const got = new Promise((res, rej) => {
    setTimeout(() => rej(new Error('sin aviso')), 15000)
    dev.channel('c').on('postgres_changes', { event: '*', schema: 'public', table: 'changes' }, (p) => p.new.table_name === 'events' && res())
      .on('system', {}, async (s) => { if (s.status === 'ok') good(await bea.from('events').insert({ title: 'E', date: '2027-01-01' })) })
      .subscribe()
  })
  await got
})
await t('siempre queda una persona admin; al desactivar se corta el acceso', async () => {
  assert.ok((await bea.from('profiles').update({ role: 'miembro' }).eq('id', bea.uid)).error)
  good(await bea.from('profiles').update({ active: false }).eq('id', dev.uid))
  assert.equal(good(await dev.from('tasks').select()).length, 0)
  assert.equal((await call({ action: 'entrar', password: PW.dev })).status, 401)
  good(await bea.from('profiles').update({ active: true }).eq('id', dev.uid))
})
await t('cambiar la contraseña propia y la de otra persona', async () => {
  assert.equal((await call({ action: 'cambiar_contrasena', current: 'mal-puesta-00', password: 'nueva-Clave-66a' }, bea.token)).status, 401)
  bea = await as(await call({ action: 'cambiar_contrasena', current: PW.bea, password: 'nueva-Clave-66a' }, bea.token))
  assert.equal((await call({ action: 'entrar', password: PW.bea })).status, 401)
  assert.ok((await call({ action: 'cambiar_contrasena', user_id: dev.uid, password: 'puesta-por-Bea-1' }, bea.token)).ok)
  assert.ok((await call({ action: 'entrar', password: 'puesta-por-Bea-1' })).access_token)
})
await t('límite de intentos', async () => {
  let last; for (let i = 0; i < 12; i++) last = await call({ action: 'entrar', password: `mala-${i}-mala` })
  assert.equal(last.status, 429)
})
console.log(`\n${n} pruebas correctas`)
process.exit(0)
