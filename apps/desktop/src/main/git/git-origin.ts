import { git } from './git-runner'

/**
 * Проект по адресу origin - одинаково на всех компьютерах (ADR 0102, 0168): путь папки у каждого
 * свой, а origin один. По нему доска трекера и записи хранилища узнают свой проект.
 */

/**
 * Адрес репозитория без способа доступа: `git@github.com:me/app.git` и
 * `https://github.com/me/app` - один проект.
 */
export const normalizeRemote = (url: string): string | null => {
  const text = url.trim().toLowerCase()

  if (!text) return null

  const scp = /^[^@/\s]+@([^:/\s]+):(.+)$/.exec(text)
  const path = scp
    ? `${scp[1]}/${scp[2]}`
    : text.replace(/^[a-z+]+:\/\//, '').replace(/^[^@/]+@/, '')

  return path.replace(/\/+$/, '').replace(/\.git$/, '') || null
}

/** Репозиторий проекта: key - адрес без способа доступа, url - как он записан у git; null - нет origin. */
export const gitRepo = async (rootPath: string): Promise<{ key: string; url: string } | null> => {
  try {
    const url = (await git(rootPath, ['remote', 'get-url', 'origin'])).stdout.trim()
    const key = normalizeRemote(url)

    return key ? { key, url } : null
  } catch {
    return null
  }
}

/** Адрес origin проекта или null (не git, нет origin, git не ответил). */
export const readRemote = async (rootPath: string): Promise<string | null> =>
  (await gitRepo(rootPath))?.key ?? null
