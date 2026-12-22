-- Una categoría de tareas para apuntar ideas sueltas. Se reconoce por is_idea, no por
-- el nombre, así que se puede renombrar, pero no borrar.
alter table public.categories
  add column is_idea boolean not null default false check (not is_idea or kind = 'tarea');
create unique index categories_una_de_ideas on public.categories (is_idea) where is_idea;
alter policy borrar on public.categories using ((select private.can_edit()) and not is_idea);
insert into public.categories (kind, name, is_idea) values ('tarea', 'IDEA', true);
update public.categories set name = 'Development' where name = 'Producto';
