import { PROJECT, SEGMENT } from './route-segments'
import type { Route } from './routes'

/**
 * Экраны хранилища и изменений проекта (ADR 0260, 0261): записи и одна запись, изменённые файлы и
 * разница одного. Своим модулем, как правка трекера: routes.ts у предела размера.
 */
export type DeskRoute =
  | { name: 'vault'; agentId: string; projectKey: string }
  | { name: 'vaultEntry'; agentId: string; projectKey: string; entryId: string }
  | { name: 'changes'; agentId: string; projectKey: string }
  /** path - путь файла от корня проекта, каким его назвала IDE в списке изменений. */
  | { name: 'diff'; agentId: string; projectKey: string; path: string }

/**
 * Путь файла в адресе - encodeURIComponent: «/» и пробелы закодированы, в куске - только то, что
 * функция оставляет как есть, и `%`. Раскодированный не длиннее пути команды git.diff.
 */
const PATH_SEGMENT = "([A-Za-z0-9_.!~*'()%-]{1,12300})"

const PATH_MAX = 4_096

const decodePath = (raw: string): string | null => {
  try {
    const path = decodeURIComponent(raw)

    return path.length > 0 && path.length <= PATH_MAX ? path : null
  } catch {
    return null
  }
}

const DESK_NAMES: ReadonlySet<string> = new Set(['vault', 'vaultEntry', 'changes', 'diff'])

/** Экран хранилища или изменений: адрес и «назад» у них свои (deskPath, deskParent). */
export const isDeskRoute = (route: Route): route is DeskRoute => DESK_NAMES.has(route.name)

export const DESK_PATTERNS: [RegExp, (parts: string[]) => DeskRoute | { name: 'notFound' }][] = [
  [
    new RegExp(`${PROJECT}/vault$`),
    ([agentId = '', projectKey = '']) => ({ name: 'vault', agentId, projectKey }),
  ],
  [
    new RegExp(`${PROJECT}/vault/${SEGMENT}$`),
    ([agentId = '', projectKey = '', entryId = '']) => ({
      name: 'vaultEntry',
      agentId,
      projectKey,
      entryId,
    }),
  ],
  [
    new RegExp(`${PROJECT}/changes$`),
    ([agentId = '', projectKey = '']) => ({ name: 'changes', agentId, projectKey }),
  ],
  [
    new RegExp(`${PROJECT}/changes/f/${PATH_SEGMENT}$`),
    ([agentId = '', projectKey = '', raw = '']) => {
      const path = decodePath(raw)

      return path === null ? { name: 'notFound' } : { name: 'diff', agentId, projectKey, path }
    },
  ],
]

export const deskPath = (route: DeskRoute): string => {
  const project = `/m/${route.agentId}/p/${route.projectKey}`

  switch (route.name) {
    case 'vault':
      return `${project}/vault`
    case 'vaultEntry':
      return `${project}/vault/${route.entryId}`
    case 'changes':
      return `${project}/changes`
    case 'diff':
      return `${project}/changes/f/${encodeURIComponent(route.path)}`
  }
}

/** Назад с открытого по ссылке: запись - к записям, разница - к изменениям, списки - к проекту. */
export const deskParent = (route: DeskRoute): Route => {
  const project = { agentId: route.agentId, projectKey: route.projectKey }

  switch (route.name) {
    case 'vaultEntry':
      return { name: 'vault', ...project }
    case 'diff':
      return { name: 'changes', ...project }
    case 'vault':
    case 'changes':
      return { name: 'project', ...project }
  }
}
