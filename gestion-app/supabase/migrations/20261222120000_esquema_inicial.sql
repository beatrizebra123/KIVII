-- KIVII · Gestión interna
-- Tablas, permisos (RLS), almacenamiento privado y sincronización.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

-- ───────────── Tablas ─────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  role text not null default 'miembro' check (role in ('admin', 'miembro', 'lector')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('tarea', 'idea')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) <= 300),
  description text not null default '',
  status text not null default 'pendiente' check (status in ('pendiente', 'en_progreso', 'completada')),
  priority text not null default 'media' check (priority in ('baja', 'media', 'alta')),
  due_date date,
  assignee uuid references public.profiles (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  created_by uuid not null default auth.uid() references public.profiles (id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  title text not null check (char_length(title) <= 300),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) <= 300),
  description text not null default '',
  status text not null default 'nueva' check (status in ('nueva', 'en_revision', 'aprobada', 'desarrollada')),
  category_id uuid references public.categories (id) on delete set null,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.idea_links (
  id uuid primary key default gen_random_uuid(),
  idea_id uuid not null references public.ideas (id) on delete cascade,
  url text not null check (url ~* '^https?://' and char_length(url) <= 2000),
  created_at timestamptz not null default now()
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (num_nonnulls(task_id, idea_id) = 1)
);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete cascade,
  path text not null unique,
  name text not null,
  mime text not null default '',
  size bigint not null default 0,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (num_nonnulls(task_id, idea_id) = 1),
  -- Un adjunto solo puede apuntar a la carpeta de su propia tarea o idea.
  check (
    (task_id is not null and starts_with(path, 'tareas/' || task_id::text || '/'))
    or (idea_id is not null and starts_with(path, 'ideas/' || idea_id::text || '/'))
  )
);

create table public.folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.folders (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  restricted boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (parent_id is distinct from id)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.folders (id) on delete restrict,
  path text not null unique check (starts_with(path, 'documentos/')),
  name text not null check (char_length(btrim(name)) between 1 and 255),
  mime text not null default '',
  size bigint not null default 0,
  category text not null default 'general' check (category in ('legal', 'tecnica', 'branding', 'financiera', 'general')),
  restricted boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.folder_access (
  folder_id uuid not null references public.folders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (folder_id, user_id)
);

create table public.document_access (
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (document_id, user_id)
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) <= 300),
  description text not null default '',
  kind text not null default 'objetivo' check (kind in ('objetivo', 'evento', 'entrega', 'fecha_limite')),
  date date not null,
  time time,
  color text not null default '#CCFF00' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  assignee uuid references public.profiles (id) on delete set null,
  completed boolean not null default false,
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Un contador por tabla: es lo único que viaja por Realtime. Cada cambio avisa
-- a los demás dispositivos, que vuelven a leer la tabla con sus propios permisos.
create table public.changes (
  table_name text primary key,
  version bigint not null default 1
);

create index on public.tasks (category_id);
create index on public.tasks (assignee);
create index on public.tasks (created_by);
create index on public.subtasks (task_id);
create index on public.ideas (category_id);
create index on public.ideas (created_by);
create index on public.idea_links (idea_id);
create index on public.comments (task_id);
create index on public.comments (idea_id);
create index on public.comments (created_by);
create index on public.attachments (task_id);
create index on public.attachments (idea_id);
create index on public.attachments (created_by);
create index on public.folders (parent_id);
create index on public.folders (created_by);
create index on public.documents (folder_id);
create index on public.documents (created_by);
create index on public.folder_access (user_id);
create index on public.document_access (user_id);
create index on public.events (assignee);
create index on public.events (created_by);

-- ───────────── Funciones de permisos ─────────────

create function private.user_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid()) and active
$$;

create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.user_role() is not null
$$;

create function private.can_edit() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.user_role() in ('admin', 'miembro'), false)
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.user_role() = 'admin', false)
$$;

-- Una carpeta se ve si se tiene acceso a ella y a todas las que la contienen.
create function private.can_see_folder(p_folder uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  with recursive up as (
    select id, parent_id, restricted, created_by from public.folders where id = p_folder
    union
    select f.id, f.parent_id, f.restricted, f.created_by
    from public.folders f join up on f.id = up.parent_id
  )
  select private.is_active() and (
    p_folder is null
    or private.is_admin()
    or (
      exists (select 1 from up)
      and not exists (
        select 1 from up
        where up.restricted
          and up.created_by <> (select auth.uid())
          and not exists (
            select 1 from public.folder_access a
            where a.folder_id = up.id and a.user_id = (select auth.uid())
          )
      )
    )
  )
$$;

create function private.folder_visible(p_id uuid, p_parent uuid, p_restricted boolean, p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and (
    private.is_admin()
    or (
      (not p_restricted or p_owner = (select auth.uid())
        or exists (select 1 from public.folder_access a where a.folder_id = p_id and a.user_id = (select auth.uid())))
      and private.can_see_folder(p_parent)
    )
  )
$$;

create function private.document_visible(p_id uuid, p_folder uuid, p_restricted boolean, p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and (
    private.is_admin()
    or (
      (not p_restricted or p_owner = (select auth.uid())
        or exists (select 1 from public.document_access a where a.document_id = p_id and a.user_id = (select auth.uid())))
      and private.can_see_folder(p_folder)
    )
  )
$$;

create function private.manages_folder(p_folder uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or (private.can_edit() and exists (
    select 1 from public.folders where id = p_folder and created_by = (select auth.uid())))
$$;

create function private.manages_document(p_document uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or (private.can_edit() and exists (
    select 1 from public.documents where id = p_document and created_by = (select auth.uid())))
$$;

-- Evita registrar un documento que apunte a un archivo subido por otra persona.
create function private.owns_object(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from storage.objects
    where bucket_id = 'archivos' and name = p_path and owner_id = (select auth.uid())::text)
$$;

create function private.can_read_object(p_path text, p_owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_active() and (
    starts_with(p_path, 'tareas/')
    or starts_with(p_path, 'ideas/')
    or exists (
      select 1 from public.documents d
      where d.path = p_path and private.document_visible(d.id, d.folder_id, d.restricted, d.created_by))
    -- Archivo recién subido que todavía no tiene ficha.
    or (p_owner = (select auth.uid())::text and not exists (select 1 from public.documents d where d.path = p_path))
  )
$$;

revoke all on schema private from public;
revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

-- ───────────── Triggers ─────────────

create function private.before_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  if to_jsonb(old) ? 'created_by' then new.created_by := old.created_by; end if;
  if to_jsonb(old) ? 'updated_at' then new.updated_at := now(); end if;
  return new;
end $$;

create function private.task_completed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completada' then
    if tg_op = 'INSERT' or old.status <> 'completada' then new.completed_at := now(); end if;
  else
    new.completed_at := null;
  end if;
  return new;
end $$;

create function private.guard_folder() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.restricted <> old.restricted and not private.manages_folder(old.id) then
    raise exception 'Solo quien creó la carpeta o una persona administradora puede cambiar su acceso';
  end if;
  if new.parent_id is distinct from old.parent_id and exists (
    with recursive up as (
      select id, parent_id from public.folders where id = new.parent_id
      union
      select f.id, f.parent_id from public.folders f join up on f.id = up.parent_id
    ) select 1 from up where id = new.id
  ) then
    raise exception 'Una carpeta no se puede mover dentro de sí misma';
  end if;
  return new;
end $$;

create function private.guard_document() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.path := old.path;
  if auth.uid() is not null and new.restricted <> old.restricted and not private.manages_document(old.id) then
    raise exception 'Solo quien subió el documento o una persona administradora puede cambiar su acceso';
  end if;
  return new;
end $$;

-- Siempre tiene que quedar al menos una persona administradora activa.
create function private.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.active and not (new.role = 'admin' and new.active) then
    perform pg_advisory_xact_lock(727401);
    if not exists (select 1 from public.profiles where id <> old.id and role = 'admin' and active) then
      raise exception 'Tiene que haber al menos una persona administradora activa';
    end if;
  end if;
  return new;
end $$;

create function private.notify_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.changes (table_name) values (tg_table_name)
  on conflict (table_name) do update set version = public.changes.version + 1;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','categories','tasks','subtasks','ideas','idea_links','comments',
                           'attachments','folders','documents','events'] loop
    execute format('create trigger a_before_update before update on public.%I for each row execute function private.before_update()', t);
  end loop;
  foreach t in array array['profiles','categories','tasks','subtasks','ideas','idea_links','comments',
                           'attachments','folders','documents','events','folder_access','document_access'] loop
    execute format('create trigger z_notify after insert or update or delete on public.%I for each statement execute function private.notify_change()', t);
    execute format('insert into public.changes (table_name) values (%L)', t);
  end loop;
end $$;

create trigger b_completed before insert or update on public.tasks for each row execute function private.task_completed();
create trigger b_guard before update on public.folders for each row execute function private.guard_folder();
create trigger b_guard before update on public.documents for each row execute function private.guard_document();
create trigger b_guard before update on public.profiles for each row execute function private.guard_profile();

-- ───────────── RLS ─────────────

do $$
declare t text;
begin
  foreach t in array array['profiles','categories','tasks','subtasks','ideas','idea_links','comments','attachments',
                           'folders','documents','events','folder_access','document_access','changes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;

  -- Contenido compartido: lo ve todo el equipo y lo editan admin y miembro.
  foreach t in array array['categories','tasks','subtasks','ideas','idea_links','events'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy ver on public.%I for select to authenticated using ((select private.is_active()))', t);
    execute format('create policy editar on public.%I for update to authenticated using ((select private.can_edit())) with check ((select private.can_edit()))', t);
    execute format('create policy borrar on public.%I for delete to authenticated using ((select private.can_edit()))', t);
  end loop;
  foreach t in array array['categories','subtasks','idea_links'] loop
    execute format('create policy crear on public.%I for insert to authenticated with check ((select private.can_edit()))', t);
  end loop;
  foreach t in array array['tasks','ideas','events'] loop
    execute format('create policy crear on public.%I for insert to authenticated with check ((select private.can_edit()) and created_by = (select auth.uid()))', t);
  end loop;
end $$;

create policy ver on public.changes for select to authenticated using ((select private.is_active()));

grant update (name, role, active) on public.profiles to authenticated;
create policy ver on public.profiles for select to authenticated using ((select private.is_active()));
create policy editar on public.profiles for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

grant insert, delete on public.comments to authenticated;
grant update (body) on public.comments to authenticated;
create policy ver on public.comments for select to authenticated using ((select private.is_active()));
create policy crear on public.comments for insert to authenticated
  with check ((select private.can_edit()) and created_by = (select auth.uid()));
create policy editar on public.comments for update to authenticated
  using ((select private.can_edit()) and created_by = (select auth.uid()))
  with check ((select private.can_edit()) and created_by = (select auth.uid()));
create policy borrar on public.comments for delete to authenticated
  using ((select private.is_admin()) or ((select private.can_edit()) and created_by = (select auth.uid())));

grant insert, delete on public.attachments to authenticated;
create policy ver on public.attachments for select to authenticated using ((select private.is_active()));
create policy crear on public.attachments for insert to authenticated
  with check ((select private.can_edit()) and created_by = (select auth.uid()));
create policy borrar on public.attachments for delete to authenticated using ((select private.can_edit()));

grant insert, delete on public.folders to authenticated;
grant update (name, parent_id, restricted) on public.folders to authenticated;
create policy ver on public.folders for select to authenticated
  using (private.folder_visible(id, parent_id, restricted, created_by));
create policy crear on public.folders for insert to authenticated
  with check ((select private.can_edit()) and created_by = (select auth.uid()) and private.can_see_folder(parent_id));
create policy editar on public.folders for update to authenticated
  using ((select private.can_edit()) and private.folder_visible(id, parent_id, restricted, created_by))
  with check ((select private.can_edit()) and private.can_see_folder(parent_id));
create policy borrar on public.folders for delete to authenticated
  using ((select private.can_edit()) and private.folder_visible(id, parent_id, restricted, created_by));

grant insert, delete on public.documents to authenticated;
grant update (name, folder_id, category, restricted) on public.documents to authenticated;
create policy ver on public.documents for select to authenticated
  using (private.document_visible(id, folder_id, restricted, created_by));
create policy crear on public.documents for insert to authenticated
  with check ((select private.can_edit()) and created_by = (select auth.uid())
    and private.can_see_folder(folder_id) and private.owns_object(path));
create policy editar on public.documents for update to authenticated
  using ((select private.can_edit()) and private.document_visible(id, folder_id, restricted, created_by))
  with check ((select private.can_edit()) and private.can_see_folder(folder_id));
create policy borrar on public.documents for delete to authenticated
  using ((select private.can_edit()) and private.document_visible(id, folder_id, restricted, created_by));

grant insert, delete on public.folder_access, public.document_access to authenticated;
create policy ver on public.folder_access for select to authenticated
  using (user_id = (select auth.uid()) or private.manages_folder(folder_id));
create policy crear on public.folder_access for insert to authenticated with check (private.manages_folder(folder_id));
create policy borrar on public.folder_access for delete to authenticated using (private.manages_folder(folder_id));
create policy ver on public.document_access for select to authenticated
  using (user_id = (select auth.uid()) or private.manages_document(document_id));
create policy crear on public.document_access for insert to authenticated with check (private.manages_document(document_id));
create policy borrar on public.document_access for delete to authenticated using (private.manages_document(document_id));

-- ───────────── Almacenamiento privado ─────────────

insert into storage.buckets (id, name, public) values ('archivos', 'archivos', false);

create policy archivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'archivos' and private.can_read_object(name, owner_id));
create policy archivos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'archivos' and (select private.can_edit())
    and (storage.foldername(name))[1] in ('tareas', 'ideas', 'documentos'));
create policy archivos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'archivos' and (select private.can_edit()) and private.can_read_object(name, owner_id));

-- ───────────── Realtime ─────────────

alter publication supabase_realtime add table public.changes;

-- ───────────── Acceso solo con contraseña ─────────────
-- Estas funciones solo las puede llamar la Edge Function «acceso» (service_role).

create table private.login_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  at timestamptz not null default now()
);
create index on private.login_attempts (at);

-- Enlaces de un solo uso para elegir contraseña. user_id vacío = crear la primera cuenta admin.
create table private.access_links (
  token_hash text primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);

create function public.srv_register_attempt(p_ip text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(727402);
  delete from private.login_attempts where at < now() - interval '1 hour';
  if (select count(*) from private.login_attempts where ip = p_ip and at > now() - interval '15 minutes') >= 10
     or (select count(*) from private.login_attempts) >= 200 then
    return false;
  end if;
  insert into private.login_attempts (ip) values (p_ip);
  return true;
end $$;

create function public.srv_clear_attempts(p_ip text) returns void
language sql security definer set search_path = '' as $$
  delete from private.login_attempts where ip = p_ip
$$;

-- Devuelve a quién pertenece la contraseña. Con p_all incluye cuentas desactivadas (para no repetirlas).
create function public.srv_match_password(p_password text, p_all boolean default false)
returns table (user_id uuid, email text)
language sql stable security definer set search_path = '' as $$
  select u.id, u.email::text
  from auth.users u join public.profiles p on p.id = u.id
  where (p.active or p_all) and u.encrypted_password <> ''
    and u.encrypted_password = extensions.crypt(p_password, u.encrypted_password)
  limit 1
$$;

create function public.srv_close_sessions(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = p_user
$$;

create function public.srv_check_link(p_hash text)
returns table (user_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select l.user_id, p.name from private.access_links l left join public.profiles p on p.id = l.user_id
  where l.token_hash = p_hash and l.used_at is null and l.expires_at > now()
$$;

create function public.srv_use_link(p_hash text) returns boolean
language sql security definer set search_path = '' as $$
  with u as (
    update private.access_links set used_at = now()
    where token_hash = p_hash and used_at is null and expires_at > now() returning 1
  ) select exists (select 1 from u)
$$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'srv\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Para el editor SQL: select private.new_access_link();            → primera cuenta admin
--                     select private.new_access_link('<id>');      → restablecer contraseña
create function private.new_access_link(p_user uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into private.access_links (token_hash, user_id, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), p_user, now() + interval '7 days');
  return v_token;
end $$;
revoke all on function private.new_access_link(uuid) from public, anon, authenticated;

-- ───────────── Categorías iniciales ─────────────

insert into public.categories (kind, name) values
  ('tarea', 'Producto'), ('tarea', 'Diseño'), ('tarea', 'Marketing'), ('tarea', 'Administración'),
  ('idea', 'Producto'), ('idea', 'Diseño'), ('idea', 'Marketing');
