import type { ProviderId } from '@shared/providers'
import { isProviderId } from '@shared/providers'
import type { TrackerAuthor } from '@shared/tracker-comments'

/**
 * Имя вставленного файла без своего имени: скриншот из буфера приходит как «image.png» или вовсе
 * без имени - в логе такой файл подписан временем, как снимок экрана в macOS.
 */
export const pastedName = (file: File, now: Date = new Date()): string => {
  if (file.name && file.name !== 'image.png') return file.name

  const extension = file.type.startsWith('image/')
    ? file.type.slice(6).replace('jpeg', 'jpg')
    : 'bin'
  const two = (value: number) => String(value).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} at ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`

  return `Screenshot ${stamp}.${extension}`
}

/** Провайдер автора-ИИ, если IDE его знает: по нему значок и имя; чужой - общий знак ИИ. */
export const authorProvider = (author: TrackerAuthor): ProviderId | null =>
  author.kind === 'ai' && isProviderId(author.provider) ? author.provider : null

/**
 * Пути, брошенные из дерева файлов проекта (от корня, папка - с «/» в конце): абсолютными, без
 * папок - комментарий держит файлы.
 */
export const projectFilePaths = (root: string, paths: readonly string[]): string[] =>
  paths
    .filter((path) => !path.endsWith('/'))
    .map((path) => `${root.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`)
