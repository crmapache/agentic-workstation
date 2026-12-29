import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

import { IS_MAC } from '../../platform'

const hashOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 24)

/** Где на Mac лежат пустые папки процессов: в пути нет имени пользователя. */
const NEUTRAL = '/private/var/tmp/agentic-workstation'

/** Папка наша и закрыта от других: общее временное открыто всем, и её мог завести кто угодно. */
const isOurs = (path: string): boolean => {
  const info = lstatSync(path)

  return info.isDirectory() && info.uid === process.getuid?.() && (info.mode & 0o077) === 0
}

/**
 * Корень пустых папок ключа. Папку процесса модель видит и может назвать гостю, а в домашней папке
 * хозяина стоит его имя. root - профиль ключа: туда папки ложатся, если общее место занято.
 */
export const emptyRoot = (root: string): string => {
  const inside = join(root, 'empty')

  if (IS_MAC) {
    try {
      mkdirSync(NEUTRAL, { recursive: true, mode: 0o700 })

      const own = join(NEUTRAL, hashOf(root))

      if (isOurs(NEUTRAL)) {
        mkdirSync(own, { recursive: true, mode: 0o700 })

        if (isOurs(own)) return own
      }
    } catch (error) {
      console.warn('[sharing] пустая папка - в профиле ключа', error)
    }
  }

  mkdirSync(inside, { recursive: true })

  return inside
}

/** Пустая папка на проект гостя: имя - хеш его пути, агент ведёт историю по папке. */
export const projectDir = (base: string, guestDir: string): string => {
  const dir = join(base, hashOf(guestDir))

  mkdirSync(dir, { recursive: true })

  return dir
}
