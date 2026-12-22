export type Role = 'admin' | 'miembro' | 'lector'
export type Profile = { id: string; name: string; role: Role; active: boolean; created_at: string }
export type Category = { id: string; kind: 'tarea' | 'idea'; name: string; is_idea: boolean; created_at: string }

export type TaskStatus = 'pendiente' | 'en_progreso' | 'completada'
export type Priority = 'baja' | 'media' | 'alta'
export type Task = {
  id: string; title: string; description: string; status: TaskStatus; priority: Priority
  due_date: string | null; assignee: string | null; category_id: string | null; color: string
  created_by: string; completed_at: string | null; created_at: string; updated_at: string
}
export type Subtask = { id: string; task_id: string; title: string; done: boolean; created_at: string }

export type IdeaStatus = 'nueva' | 'en_revision' | 'aprobada' | 'desarrollada'
export type Idea = {
  id: string; title: string; description: string; status: IdeaStatus; category_id: string | null
  created_by: string; created_at: string; updated_at: string
}
export type IdeaLink = { id: string; idea_id: string; url: string; created_at: string }

export type Comment = {
  id: string; task_id: string | null; idea_id: string | null; body: string; created_by: string; created_at: string
}
export type FileInfo = { path: string; name: string; mime: string; size: number }
export type Attachment = FileInfo & {
  id: string; task_id: string | null; idea_id: string | null; created_by: string; created_at: string
}

export type Folder = {
  id: string; parent_id: string | null; name: string; restricted: boolean; created_by: string; created_at: string
}
export type DocCategory = 'legal' | 'tecnica' | 'branding' | 'financiera' | 'general'
export type Doc = FileInfo & {
  id: string; folder_id: string | null; category: DocCategory; restricted: boolean; created_by: string; created_at: string
}
export type FolderAccess = { folder_id: string; user_id: string }
export type DocAccess = { document_id: string; user_id: string }

export type EventKind = 'objetivo' | 'evento' | 'entrega' | 'fecha_limite'
export type CalEvent = {
  id: string; title: string; description: string; kind: EventKind; date: string; time: string | null
  color: string; assignee: string | null; completed: boolean; created_by: string; created_at: string; updated_at: string
}

export type Tables = {
  profiles: Profile; categories: Category; tasks: Task; subtasks: Subtask; ideas: Idea; idea_links: IdeaLink
  comments: Comment; attachments: Attachment; folders: Folder; documents: Doc
  folder_access: FolderAccess; document_access: DocAccess; events: CalEvent
}
export type TableName = keyof Tables

export const TASK_STATUS: Record<TaskStatus, string> = { pendiente: 'Pendiente', en_progreso: 'En progreso', completada: 'Completada' }
export const PRIORITY: Record<Priority, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' }
export const IDEA_STATUS: Record<IdeaStatus, string> = { nueva: 'Nueva', en_revision: 'En revisión', aprobada: 'Aprobada', desarrollada: 'Desarrollada' }
export const DOC_CATEGORY: Record<DocCategory, string> = { general: 'General', legal: 'Legal', tecnica: 'Técnica', branding: 'Branding', financiera: 'Financiera' }
export const EVENT_KIND: Record<EventKind, string> = { objetivo: 'Objetivo', evento: 'Evento', entrega: 'Entrega', fecha_limite: 'Fecha límite' }
export const ROLE: Record<Role, string> = { admin: 'Administración', miembro: 'Miembro', lector: 'Solo lectura' }
