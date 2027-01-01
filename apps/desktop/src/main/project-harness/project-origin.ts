import { statSync, readFileSync, realpathSync } from 'node:fs'
import { sep, join, dirname, resolve, relative } from 'node:path'

/** Папка с `.git` над path, включая её: у репозитория это папка, у worktree - файл со ссылкой. */
const gitRootOf = (path: string): { root: string; isLinked: boolean } | null => {
  for (let dir = path; ; dir = dirname(dir)) {
    const found = statSync(join(dir, '.git'), { throwIfNoEntry: false })

    if (found) return { root: dir, isLinked: found.isFile() }
    if (dirname(dir) === dir) return null
  }
}

/**
 * Папка исходного проекта для папки в его worktree: в `.git` worktree лежит ссылка на
 * `<репозиторий>/.git/worktrees/<имя>`. Проект-подпапка репозитория остаётся той же подпапкой.
 * Не worktree - null. Синхронно: спрашивают при каждом подъёме процесса, а это один файл в строку.
 */
export const worktreeOrigin = (path: string): string | null => {
  const git = gitRootOf(path)

  if (!git?.isLinked) return null

  const link = /^gitdir:\s*(.+)$/m.exec(readFileSync(join(git.root, '.git'), 'utf8'))?.[1]?.trim()

  if (!link) return null

  const gitDir = resolve(git.root, link)
  const at = gitDir.lastIndexOf(`${sep}.git${sep}worktrees${sep}`)

  return at > 0 ? join(gitDir.slice(0, at), relative(git.root, path)) : null
}

/** Путь без ссылок; папки нет - как есть. */
export const realPathOf = (path: string): string => {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}
