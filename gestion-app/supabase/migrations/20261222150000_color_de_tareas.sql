-- Color con el que cada tarea aparece en el calendario. Las que ya existen quedan en el neutro.
alter table public.tasks
  add column color text not null default '#D9D2CC' check (color ~ '^#[0-9A-Fa-f]{6}$');
