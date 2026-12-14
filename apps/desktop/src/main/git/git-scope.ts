import { exitCodeOf } from './git-output'
import { git } from './git-runner'

/**
 * Папка - рабочее дерево git и сама не игнорируется: тогда о ней можно спрашивать git (поиск,
 * изменения, история, worktree). Второе важно: если домашняя папка - репозиторий dotfiles с `*`
 * в .gitignore, любой проект без своего .git оказывается «внутри git», где всё игнорируется, и
 * git не ответил бы о нём ничего. Тогда честнее считать папку не-git и обходить её самим.
 *
 * Код выхода check-ignore неоднозначен (1 - «не игнорируется», но и заглушка git
 * без Command Line Tools отвечает 1), поэтому рабочее дерево проверяет rev-parse
 * по ответу, а не по коду.
 */
export const isGitScope = async (rootPath: string): Promise<boolean> => {
  const [insideWorkTree, ignored] = await Promise.all([
    git(rootPath, ['rev-parse', '--is-inside-work-tree']).then(
      ({ stdout }) => stdout.trim() === 'true',
      () => false,
    ),
    git(rootPath, ['check-ignore', '-q', '--', '.']).then(
      () => true,
      (error: unknown) => exitCodeOf(error) !== 1,
    ),
  ])

  return insideWorkTree && !ignored
}
