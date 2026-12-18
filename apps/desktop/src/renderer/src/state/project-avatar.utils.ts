import type { Project } from '@shared/workspace'

import { baseName } from '../lib/path.utils'
import { HOME_ICON, AVATAR_TONES, HOME_AVATAR_TONE } from './project-avatar.constants'
import type { ProjectTone, ProjectOwner, ProjectAvatar } from './project-avatar.types'

/**
 * Инициалы проекта, как в WebStorm: первые буквы двух первых слов имени
 * (agentic-workstation → AW, roasRadar → RR), у имени из одного слова - две первые буквы. Значок
 * один на всю IDE: шапка, меню проекта, плашки проектов у коннектора.
 */
export const projectInitials = (name: string): string => {
  const words = name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const [first = '', second] = words
  const initials = second ? `${first[0]}${second[0]}` : first.slice(0, 2)

  return initials.toUpperCase() || '?'
}

/** Цвет значка по имени: один и тот же проект всегда одного цвета. */
export const projectTone = (name: string): ProjectTone => {
  let hash = 0

  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0

  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? 0
}

/** Значок проекта для Avatar: у дома - его знак, у остальных - буквы и цвет по имени. */
export const projectAvatar = (project: Pick<Project, 'name' | 'home'>): ProjectAvatar =>
  project.home
    ? { icon: HOME_ICON, tone: HOME_AVATAR_TONE }
    : { initials: projectInitials(project.name), tone: projectTone(project.name) }

/**
 * Чей предмет по папке проекта (ADR 0238): открытый проект - своим именем и значком, дом - словом
 * дома и его знаком, закрытый - последней частью пути и значком по ней (тем же, что был у вкладки).
 * Пустая папка - ничьё: напоминание календаря, сообщение без разговора.
 */
export const projectOwner = (
  rootPath: string,
  projects: readonly Project[],
  homeLabel: string,
): ProjectOwner | undefined => {
  if (!rootPath) return undefined

  const project = projects.find((one) => one.rootPath === rootPath)
  const name = project?.home ? homeLabel : (project?.name ?? baseName(rootPath))

  return { avatar: projectAvatar(project?.home ? { name, home: true } : { name }), name }
}
