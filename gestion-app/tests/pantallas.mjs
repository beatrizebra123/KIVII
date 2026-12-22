// Recorre la app con dos personas a la vez contra un Supabase LOCAL.
// Uso: node tests/pantallas.mjs <enlace> <carpeta de archivos> <carpeta de capturas>
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const [token, fx, shots] = process.argv.slice(2)
const BASE = process.env.BASE ?? 'http://localhost:4000/gestionydeberes'
const exe = process.env.CHROME ?? '/opt/pw-browsers/chromium'
const browser = await chromium.launch({ executablePath: exe, env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } })
const errors = []
const person = async (who, options = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-ES', timezoneId: 'Europe/Madrid', ...options })
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${who}: ${m.text()}`) })
  return page
}
let n = 0, failed = 0
const t = async (name, fn) => {
  try { await fn(); n++; console.log('✓', name) } catch (e) {
    failed++; console.log('✗', name, '\n  ', String(e.message).split('\n').slice(0, 6).join('\n   '))
    await bea.screenshot({ path: `${shots}/fallo-${failed}.png` })
    for (const p of [bea, dev]) for (let i = 0; i < 3; i++) await p?.keyboard.press('Escape')
  }
}
const snap = (p, name) => p.waitForTimeout(350).then(() => p.screenshot({ path: `${shots}/${name}.png` }))
const nav = (p, name) => p.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name }).click()
const newTask = async (p, title, more = async () => {}) => {
  await p.getByRole('button', { name: 'Nueva tarea' }).click()
  const d = p.getByRole('dialog', { name: 'Nueva tarea' })
  await d.getByLabel('Título').fill(title); await more(d)
  await d.getByLabel('Título').press('Enter'); await d.waitFor({ state: 'detached' })
}
const inDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv') }
const saved = (p) => p.getByText('Todo guardado').waitFor({ state: 'attached' })
const dropFiles = async (p, selector, names) => {
  const files = names.map((name) => ({ name, b64: readFileSync(`${fx}/${name}`).toString('base64') }))
  const dt = await p.evaluateHandle((list) => {
    const d = new DataTransfer()
    for (const f of list) d.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: /png$/.test(f.name) ? 'image/png' : /jpg$/.test(f.name) ? 'image/jpeg' : '' }))
    return d
  }, files)
  for (const type of ['dragenter', 'dragover', 'drop']) await p.dispatchEvent(selector, type, { dataTransfer: dt })
}
const bea = await person('bea')
let dev

await t('alta por enlace: nombre y contraseña', async () => {
  await bea.goto(`${BASE}/#enlace=${token}`)
  await bea.getByLabel('Tu nombre').fill('Bea')
  await bea.getByLabel('Contraseña (mínimo 6 caracteres)').fill('manzana-Roja-77')
  await bea.getByLabel('Repite la contraseña').fill('manzana-Roja-77')
  await snap(bea, '00-alta')
  await bea.getByRole('button', { name: 'Guardar y entrar' }).click()
  await bea.getByRole('heading', { name: /Tareas de hoy/ }).waitFor()
})
await t('añadir al developer y que entre solo con contraseña', async () => {
  await nav(bea, 'Equipo')
  await bea.getByRole('button', { name: 'Añadir persona' }).click()
  await bea.getByRole('dialog').getByLabel('Nombre').fill('Alex Dev')
  await bea.getByLabel(/Contraseña \(mínimo/).fill('kivii123')
  await bea.getByRole('button', { name: 'Añadir', exact: true }).click()
  await bea.getByRole('dialog').waitFor({ state: 'detached' })
  dev = await person('dev', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await dev.goto(`${BASE}/`)
  await dev.getByLabel('Contraseña').fill('incorrecta-1')
  await dev.getByRole('button', { name: 'Entrar' }).click()
  await dev.getByText('Contraseña incorrecta.').waitFor()
  await dev.getByLabel('Contraseña').fill('kivii123')
  await dev.getByRole('button', { name: 'Entrar' }).click()
  await dev.getByRole('heading', { name: /Tareas de hoy/ }).waitFor()
  await snap(bea, '01-equipo')
})
await t('tareas: crear, y aparece en el otro dispositivo sin recargar', async () => {
  await nav(bea, 'Tareas'); await nav(dev, 'Tareas')
  await dev.waitForTimeout(1500)
  for (const x of ['Preparar la beta', 'Revisar textos legales', 'Publicar en Instagram']) {
    await newTask(bea, x)
  }
  await dev.getByText('Preparar la beta').waitFor()
})
await t('tareas: crear con descripción, fecha y responsable', async () => {
  await newTask(bea, 'Llamar al banco', async (d) => {
    await d.getByLabel('Descripción').fill('Preguntar por la cuenta de empresa.')
    await d.getByLabel('Fecha').fill(inDays(1)); await d.getByLabel('Responsable').selectOption({ label: 'Alex Dev' })
    await snap(bea, '22-nueva-tarea')
  })
  await dev.locator('.task', { hasText: 'Llamar al banco' }).getByText('Mañana').waitFor()
  await dev.getByText('Llamar al banco').click()
  const d = dev.getByRole('dialog')
  assert.equal(await d.getByLabel('Descripción').inputValue(), 'Preguntar por la cuenta de empresa.')
  assert.equal(await d.getByLabel('Fecha').inputValue(), inDays(1))
  await dev.getByRole('button', { name: 'Cerrar' }).click(); await d.waitFor({ state: 'detached' })
  await dev.getByRole('button', { name: 'Nueva tarea' }).click(); await snap(dev, '23-nueva-tarea-movil')
  await dev.getByRole('button', { name: 'Cerrar' }).click()
  await bea.getByText('Llamar al banco').click(); await bea.getByRole('dialog').getByRole('button', { name: 'Eliminar', exact: true }).click()
  await bea.getByRole('dialog', { name: '' }).getByRole('button', { name: 'Eliminar' }).last().click()
  await bea.getByText('Llamar al banco').waitFor({ state: 'detached' }); await dev.getByText('Llamar al banco').waitFor({ state: 'detached' })
})
await t('tareas: detalle, subtareas, comentario y archivo', async () => {
  await bea.getByText('Preparar la beta').click()
  const d = bea.getByRole('dialog')
  await d.getByLabel('Descripción').fill('Lista de personas y encuesta final.')
  await d.getByLabel('Responsable').selectOption({ label: 'Alex Dev' })
  await d.getByLabel('Prioridad').selectOption('alta')
  await d.getByLabel('Estado').selectOption('en_progreso')
  await d.getByLabel('Categoría').selectOption({ label: 'Producto' })
  await d.getByLabel('Fecha').fill(inDays(3))
  for (const s of ['Invitar a diez autónomos', 'Escribir la encuesta']) { await d.getByLabel('Añadir subtarea').fill(s); await bea.keyboard.press('Enter') }
  await d.getByRole('checkbox', { name: 'Invitar a diez autónomos' }).click()
  await dropFiles(bea, 'dialog .drop', ['paleta.jpg'])
  await d.getByRole('button', { name: /paleta\.jpg/ }).first().waitFor()
  await d.getByLabel('Escribe un comentario').fill('¿Lo vemos mañana?'); await bea.keyboard.press('Enter')
  await saved(bea); await snap(bea, '02-tarea')
  await dev.getByText('Preparar la beta').click()
  await dev.getByText('¿Lo vemos mañana?').waitFor()
  await dev.getByLabel('Escribe un comentario').fill('Sí, a las diez.'); await dev.getByRole('button', { name: 'Enviar comentario' }).click()
  await d.getByText('Sí, a las diez.').waitFor()
  await snap(dev, '03-tarea-movil')
  await dev.getByRole('button', { name: 'Cerrar' }).click()
  await bea.keyboard.press('Escape')
})
await t('tareas: completar pone la fila en verde en ambos; filtros', async () => {
  await bea.getByRole('checkbox', { name: 'Completar Publicar en Instagram' }).click()
  await dev.locator('.task.done', { hasText: 'Publicar en Instagram' }).waitFor()
  await bea.waitForTimeout(300) // Espera a que termine la transición de color
  const bg = await bea.locator('.task.done').evaluate((e) => getComputedStyle(e.querySelector('.tick')).backgroundColor)
  assert.equal(bg, 'rgb(204, 255, 0)')
  await snap(bea, '04-tareas'); await snap(dev, '05-tareas-movil')
  const f = bea.getByRole('group', { name: 'Estado' })
  await f.getByRole('button', { name: 'En progreso' }).click(); assert.equal(await bea.locator('.task').count(), 1)
  await f.getByRole('button', { name: 'Completadas' }).click(); assert.equal(await bea.locator('.task').count(), 1)
  await f.getByRole('button', { name: 'Pendientes' }).click(); assert.equal(await bea.locator('.task').count(), 1)
  await f.getByRole('button', { name: 'Todas' }).click()
})
await t('categorías: crear y renombrar', async () => {
  await bea.getByRole('button', { name: 'Categorías' }).click()
  await bea.getByLabel('Nueva categoría').fill('Ventas'); await bea.keyboard.press('Enter')
  const last = bea.getByLabel('Nombre de la categoría').last()
  await last.fill('Ventas y socios'); await last.blur(); await saved(bea)
  await bea.keyboard.press('Escape')
  await bea.getByLabel('Categoría').getByText('Ventas y socios').waitFor({ state: 'attached' })
})
await t('eliminar tarea pide confirmación', async () => {
  await bea.getByText('Revisar textos legales').click()
  await bea.getByRole('button', { name: 'Eliminar', exact: true }).click()
  await bea.getByRole('button', { name: 'Cancelar' }).click()
  await bea.getByRole('button', { name: 'Eliminar', exact: true }).click()
  await bea.getByRole('dialog', { name: '' }).getByRole('button', { name: 'Eliminar' }).last().click()
  await dev.getByText('Revisar textos legales').waitFor({ state: 'detached' })
})
await t('ideas: soltar imagen crea tarjeta; enlace, estado y comentario', async () => {
  await nav(bea, 'Ideas'); await nav(dev, 'Ideas')
  await dropFiles(bea, '.page-drop', ['moodboard.png'])
  const d = bea.getByRole('dialog')
  await d.getByLabel('Título').fill('Nueva pantalla de facturas')
  await d.getByLabel('Descripción').fill('Un resumen grande arriba y las facturas debajo.')
  await d.getByLabel('Categoría').selectOption({ label: 'Diseño' })
  await d.getByLabel('Estado').selectOption('en_revision')
  await d.getByLabel('Añadir enlace').fill('dribbble.com/shots'); await bea.keyboard.press('Enter')
  await d.getByRole('link', { name: 'dribbble.com/shots' }).waitFor()
  await d.getByLabel('Añadir enlace').fill('javascript:alert(1)'); await bea.keyboard.press('Enter')
  await bea.getByText('Ese enlace no parece válido.').waitFor()
  await d.locator('.gallery img').waitFor()
  await saved(bea); await snap(bea, '06-idea')
  await d.getByRole('button', { name: 'Cerrar' }).click()
  await dev.getByText('Nueva pantalla de facturas').waitFor()
  await dev.locator('.cover img').waitFor()
})
await t('ideas: una idea vacía no deja tarjeta', async () => {
  await bea.getByRole('button', { name: 'Nueva idea' }).click()
  await bea.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  await bea.waitForTimeout(400)
  assert.equal(await bea.locator('.ideas > li').count(), 1)
  await bea.getByRole('button', { name: 'Nueva idea' }).click()
  await bea.getByRole('dialog').getByLabel('Título').fill('Programa de recomendaciones')
  await bea.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  await bea.locator('.idea', { hasText: 'Programa de recomendaciones' }).waitFor()
  await saved(bea); await snap(bea, '07-ideas'); await snap(dev, '08-ideas-movil')
})
await t('documentos: carpeta, subcarpeta y subida por categorías', async () => {
  await nav(bea, 'Documentos'); await nav(dev, 'Documentos')
  for (const f of ['Contratos', '2026']) {
    await bea.getByRole('button', { name: 'Nueva carpeta' }).click()
    await bea.getByRole('dialog').getByLabel('Nombre').fill(f)
    await bea.getByRole('button', { name: 'Crear carpeta' }).click()
    await bea.getByRole('button', { name: f, exact: true }).click()
  }
  await bea.getByRole('button', { name: 'Documentos', exact: true }).click()
  await dropFiles(bea, '.page-drop', readdirSync(fx).filter((f) => /docx|xlsx/.test(f)))
  await bea.getByRole('button', { name: 'Subir', exact: true }).last().click()
  await bea.getByRole('dialog').waitFor({ state: 'detached' })
  await dev.getByText('Presupuesto.xlsx').waitFor()
})
await t('documentos: lo legal sube restringido y el developer no lo ve hasta darle acceso', async () => {
  await dropFiles(bea, '.page-drop', ['Contrato legal.pdf'])
  const d = bea.getByRole('dialog')
  await d.getByLabel('Categoría').selectOption('legal')
  assert.ok(await d.getByLabel('Solo las personas elegidas').isChecked())
  await snap(bea, '09-subir')
  await d.getByRole('button', { name: 'Subir', exact: true }).click(); await d.waitFor({ state: 'detached' })
  await bea.getByText('Contrato legal.pdf').waitFor()
  await dev.waitForTimeout(1500)
  assert.equal(await dev.getByText('Contrato legal.pdf').count(), 0)
  await bea.getByText('Contrato legal.pdf').click()
  await d.getByLabel('Alex Dev').check()
  await dev.getByText('Contrato legal.pdf').waitFor()
  await snap(bea, '10-documento')
  await d.getByLabel('Alex Dev').uncheck()
  await dev.getByText('Contrato legal.pdf').waitFor({ state: 'detached' })
  await bea.keyboard.press('Escape')
})
await t('documentos: vista previa de Word y Excel, buscar, descargar y mover', async () => {
  await bea.getByText('Acta reunión.docx').click()
  await bea.frameLocator('iframe').getByText('Acta de la reunión de KIVII').waitFor()
  const [dl] = await Promise.all([bea.waitForEvent('download'), bea.getByRole('button', { name: 'Descargar' }).click()])
  assert.equal(dl.suggestedFilename().normalize(), 'Acta reunión.docx')
  await bea.getByRole('dialog').getByLabel('Carpeta').selectOption({ label: 'Contratos / 2026' })
  await bea.keyboard.press('Escape')
  await bea.getByText('Presupuesto.xlsx').click()
  await bea.getByRole('cell', { name: '12,5' }).waitFor(); await snap(bea, '11-excel')
  await bea.keyboard.press('Escape')
  await bea.getByRole('dialog').waitFor({ state: 'detached' })
  await bea.getByLabel('Buscar archivos').fill('reunion')
  await bea.getByText('Contratos / 2026').waitFor()
  await bea.getByText('Acta reunión.docx').click()
  await bea.getByRole('dialog').getByLabel('Carpeta').waitFor(); await bea.keyboard.press('Escape')
  await bea.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await bea.getByLabel('Buscar archivos').inputValue(), 'reunion')
  await bea.getByLabel('Buscar archivos').fill(''); await snap(bea, '12-documentos'); await snap(dev, '13-documentos-movil')
})
const inMonth = (d) => `${new Date().toLocaleDateString('sv').slice(0, 8)}${String(d).padStart(2, '0')}`
await t('calendario: crear, color, arrastrar y vistas', async () => {
  await nav(bea, 'Inicio'); await nav(dev, 'Inicio')
  assert.equal(await bea.getByRole('link', { name: 'Calendario' }).count(), 0)
  for (const [title, day, kind, color] of [['Lanzar la beta', 24, 'objetivo', '#CCFF00'], ['Entrega del diseño', 23, 'entrega', '#FFB74A'], ['Reunión con gestoría', 28, 'evento', '#8AB6FF']]) {
    await bea.getByRole('button', { name: 'Nuevo', exact: true }).click()
    const d = bea.getByRole('dialog')
    await d.getByLabel('Título').fill(title); await d.getByLabel('Tipo').selectOption(kind)
    await d.getByLabel('Fecha', { exact: true }).fill(inMonth(day)); await d.getByLabel(`Color ${color}`).click()
    await d.getByRole('button', { name: 'Crear' }).click()
  }
  const chip = bea.locator('.chip', { hasText: 'Lanzar la beta' })
  const target = bea.locator('.cal-day:not(.outside)').nth(29)
  const a = await chip.boundingBox(), b = await target.boundingBox()
  await bea.mouse.move(a.x + 20, a.y + 10); await bea.mouse.down()
  await bea.mouse.move(b.x + 40, b.y + 60, { steps: 12 }); await bea.mouse.up()
  await target.getByText('Lanzar la beta').waitFor(); await saved(bea)
  await snap(bea, '14-calendario')
  await dev.getByRole('button', { name: new RegExp(`\\b30 de ${new Date().toLocaleDateString("es-ES", { month: "long" })}`) }).click()
  await dev.locator('.task', { hasText: 'Lanzar la beta' }).waitFor(); await snap(dev, '15-calendario-movil')
  await bea.getByRole('button', { name: 'Semana' }).click(); await snap(bea, '16-semana')
  await bea.getByRole('button', { name: 'Lista' }).click(); assert.equal(await bea.locator('.task').count(), 3)
  await bea.getByRole('checkbox', { name: 'Completar Entrega del diseño' }).click()
  await bea.locator('.task.done').waitFor(); await snap(bea, '17-lista')
})
await t('inicio: objetivo del mes y tareas de hoy, en ambos', async () => {
  await dev.getByLabel('Objetivo del mes').first().waitFor()
  assert.equal(await bea.getByLabel('Objetivo del mes').inputValue(), 'Lanzar la beta')
  await bea.getByRole('button', { name: 'Mes' }).click()
  await bea.getByRole('button', { name: 'Siguiente' }).click()
  const g = bea.getByPlaceholder(/Escribe el objetivo de/)
  await g.fill('Conseguir cien autónomos'); await bea.keyboard.press('Enter')
  await bea.locator('.chip', { hasText: 'Conseguir cien' }).waitFor()
  await bea.waitForTimeout(500); assert.equal(await bea.locator('.chip', { hasText: 'Conseguir cien' }).count(), 1)
  await bea.getByRole('button', { name: 'Hoy', exact: true }).click()
  for (const x of ['Llamar a la gestoría', 'Responder a la imprenta']) await newTask(bea, x)
  await dev.getByRole('button', { name: 'Llamar a la gestoría', exact: true }).waitFor()
  await dev.getByRole('checkbox', { name: 'Completar Llamar a la gestoría' }).click()
  await bea.locator('.lines .done', { hasText: 'Llamar a la gestoría' }).waitFor()
  await bea.getByRole('button', { name: 'Responder a la imprenta' }).click()
  await bea.getByRole('dialog').getByLabel('Añadir subtarea').waitFor(); await bea.keyboard.press('Escape')
  await bea.locator('.chip', { hasText: 'Lanzar la beta' }).click(); await bea.getByRole('dialog').getByLabel('Tipo').waitFor(); await bea.keyboard.press('Escape')
})
await t('una lectura lenta no tapa lo que se acaba de guardar', async () => {
  await saved(bea); await bea.waitForTimeout(500)
  // La lectura sale antes de guardar y su respuesta llega justo después, sin aviso todavía del servidor.
  let release, reads = 0
  const written = new Promise((ok) => { release = ok })
  await bea.route(/rest\/v1\/tasks/, async (r) => {
    if (r.request().method() === 'POST') { const res = await r.fetch(); await r.fulfill({ response: res }); setTimeout(release, 5); return }
    if (r.request().method() !== 'GET') return r.continue()
    if (reads++) { await new Promise((ok) => setTimeout(ok, 1000)); return r.continue() }
    const res = await r.fetch(); await written; await r.fulfill({ response: res })
  })
  await bea.evaluate(() => {
    window.dispatchEvent(new Event('online'))
    window.lost = 0; let seen = false
    const look = () => {
      const on = document.querySelector('.day-list').textContent.includes('Tarea con lectura lenta')
      if (seen && !on) window.lost++
      seen ||= on; requestAnimationFrame(look)
    }
    look()
  })
  await bea.waitForTimeout(300)
  await newTask(bea, 'Tarea con lectura lenta')
  await bea.waitForTimeout(2500)
  assert.ok(reads > 1); assert.equal(await bea.evaluate(() => window.lost), 0, 'ha desaparecido de la pantalla')
  await bea.getByRole('button', { name: 'Tarea con lectura lenta', exact: true }).waitFor()
  await bea.unroute(/rest\/v1\/tasks/)
})
await t('recargar conserva los datos y la sesión', async () => {
  await nav(bea, 'Inicio'); await bea.getByRole('heading', { name: /Tareas de hoy/ }).waitFor(); await saved(bea); await bea.reload()
  for (const x of ['Responder a la imprenta', 'Lanzar la beta']) await bea.getByText(x).first().waitFor()
  await snap(bea, '18-inicio'); await nav(dev, 'Inicio'); await snap(dev, '19-inicio-movil')
  await bea.setViewportSize({ width: 820, height: 1100 }); await snap(bea, '20-inicio-tablet')
  for (const p of ['Tareas', 'Ideas', 'Documentos', 'Equipo', 'Inicio']) for (const w of [bea, dev]) {
    await nav(w, p); await w.waitForTimeout(150)
    assert.ok(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `desborda a lo ancho: ${p}`)
  }
  await bea.setViewportSize({ width: 1440, height: 900 })
})
await t('sin conexión: el cambio espera y se guarda al volver', async () => {
  await nav(bea, 'Tareas'); await nav(dev, 'Tareas')
  await bea.context().setOffline(true)
  await newTask(bea, 'Escrita sin conexión')
  await bea.getByText('Sin conexión, reintentando').waitFor({ timeout: 20000 })
  await bea.context().setOffline(false)
  await dev.getByText('Escrita sin conexión').waitFor({ timeout: 20000 })
})
await t('salir vuelve a la entrada', async () => {
  await bea.getByRole('button', { name: 'Salir' }).click()
  await bea.getByLabel('Contraseña').waitFor(); await snap(bea, '21-entrada')
})
await browser.close()
const real = errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|401 \(Unauthorized\)/.test(e))
console.log(`\n${n} correctas, ${failed} con fallo`, real.length ? `\nErrores de consola:\n${[...new Set(real)].slice(0, 12).join('\n')}` : '· sin errores de consola')
process.exit(failed ? 1 : 0)
