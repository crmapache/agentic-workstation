import { sep, relative } from 'node:path'

/**
 * Файлы проекта, правка которых - та же команда: их содержимое выполняют git, редактор, агент или
 * оболочка, и человек, разрешивший правки кода, этого не разрешал.
 */
const FOLDERS: readonly string[] = [
  '.git',
  '.claude',
  '.codex',
  '.agents',
  '.gemini',
  '.kimi-code',
  '.opencode',
  '.cursor',
  '.vscode',
  '.idea',
  '.husky',
  '.githooks',
  '.devcontainer',
]

const FILES: readonly string[] = [
  '.mcp.json',
  '.envrc',
  '.gitmodules',
  '.gitattributes',
  '.gitconfig',
  '.npmrc',
  '.yarnrc.yml',
  '.bashrc',
  '.zshrc',
  '.profile',
]

/** Регистр не в счёт: на диске Mac и Windows `.GIT` - та же папка. */
export const isGuardedPath = (projectPath: string, path: string): boolean => {
  const parts = relative(projectPath, path).toLowerCase().split(sep)

  return parts.some((part) => FOLDERS.includes(part)) || FILES.includes(parts.at(-1) ?? '')
}
