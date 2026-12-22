# KIVII · Gestión interna

Espacio de trabajo privado en `kiviiapp.com/gestionydeberes`: inicio con el objetivo del mes, el calendario y las tareas de hoy; tareas, ideas y documentos.
Next.js + TypeScript + Supabase.

## Cómo está montado

- La app es estática (`output: 'export'`). No hay servidor propio: la seguridad vive en Supabase.
- **Datos y permisos:** `supabase/migrations`. Todas las tablas tienen RLS; los archivos están en un bucket privado.
- **Acceso:** se entra solo con contraseña. Cada persona tiene la suya y la Edge Function `acceso` la cambia por una
  sesión normal de Supabase Auth. Hay límite de intentos.
- **Tiempo real:** cada cambio sube un contador en `changes`; los demás dispositivos lo reciben y releen esa tabla con sus permisos.

## En local

```bash
npm install
npx supabase start            # necesita Docker
cp .env.example .env.local    # pon la URL y la clave publicable que muestra el comando anterior
npm run dev                   # http://localhost:3000/gestionydeberes
```

La primera cuenta se crea con un enlace de un solo uso. En el editor SQL: `select private.new_access_link();`
y se abre `…/gestionydeberes/#enlace=RESULTADO`. Para restablecer una contraseña olvidada:
`select private.new_access_link('ID_DE_LA_PERSONA');`.

## Publicar

- **kiviiapp.com (GitHub Pages):** con los valores reales en `.env.local`, `./scripts/publicar.sh`.
- **Vercel:** importa el repositorio, elige `gestion-app` como *Root Directory* y añade las dos variables de `.env.example`.

Los cambios de base de datos van en una migración nueva (`npx supabase migration new nombre`, `npx supabase db push`)
y la función con `npx supabase functions deploy acceso`.

## Pruebas

Las dos se ejecutan contra un Supabase local recién iniciado y necesitan un enlace de alta sin usar:
`node tests/permisos.mjs ENLACE` y `node tests/pantallas.mjs ENLACE CARPETA_ARCHIVOS CARPETA_CAPTURAS`.
