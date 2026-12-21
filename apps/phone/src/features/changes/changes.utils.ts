import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/** Имя файла и его папка - отдельно: в строке узнают по имени, папка - подписью под ним. */
export const splitPath = (path: string): { name: string; folder: string } => {
  const at = path.lastIndexOf('/')

  return at === -1
    ? { name: path, folder: '' }
    : { name: path.slice(at + 1), folder: path.slice(0, at) }
}

/** Тон вида изменения - как у списка Changes окна: новое зелёным, удалённое красным, конфликт - внимание. */
export const KIND_TONES: Readonly<Record<string, BadgeTone>> = {
  modified: 'info',
  added: 'success',
  untracked: 'success',
  deleted: 'danger',
  renamed: 'neutral',
  conflict: 'warning',
}
