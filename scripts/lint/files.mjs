import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Какие файлы проверять и как разложить их по процессам (ADR 0281). */

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')

/** Кто что проверяет. Поменялись правила - затронутыми становятся все файлы этого линтера. */
const TOOLS = [
  {
    tool: 'eslint',
    takes: /\.[cm]?[jt]sx?$/,
    rules: /^(eslint\.config\.mjs|tsconfig\.base\.json)$/,
  },
  { tool: 'stylelint', takes: /\.s?css$/, rules: /^stylelint\.config\.mjs$/ },
  { tool: 'prettier', takes: /./, rules: /^\.prettier(rc\.json|ignore)$/ },
]

const WINDOW = 'desktop window'

/**
 * Сколько файлов в одном процессе. ESLint с типами держит открытыми все проверенные файлы и перебирает их на каждый
 * новый: на тысяче это незаметно, на пяти тысячах он встаёт. Окно - мельче: его файлы разбирает ещё и компилятор
 * React, а самая долгая часть решает, когда кончится всё.
 */
const CHUNK = { eslint: 1100, stylelint: 400, prettier: 1600 }
const WINDOW_CHUNK = 700

const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const listOf = (...args) =>
  git(...args)
    .split('\0')
    .filter(Boolean)

/** От чего считать правки: точка, где ветка отошла от main на сервере; нет сети и main - от HEAD. */
const baseOf = () => {
  for (const main of ['origin/main', 'main']) {
    try {
      return git('merge-base', 'HEAD', main).trim()
    } catch {
      // Такой ветки в этой копии нет.
    }
  }

  return 'HEAD'
}

const untracked = () => listOf('ls-files', '-z', '--others', '--exclude-standard')

export const allFiles = () => [...listOf('ls-files', '-z'), ...untracked()]

/** Правки ветки, индекса и рабочей папки вместе; удалённых файлов нет. */
export const touchedFiles = () => [
  ...listOf('diff', '--name-only', '-z', '--diff-filter=d', baseOf()),
  ...untracked(),
]

/** Названные руками: путь от того места, где позвали; папка - всё, что в ней. */
export const namedFiles = (names, all = allFiles()) => {
  const wanted = names.map((name) =>
    relative(ROOT, resolve(process.env.INIT_CWD ?? '.', name)).replaceAll('\\', '/'),
  )

  return all.filter((file) => wanted.some((one) => file === one || file.startsWith(`${one}/`)))
}

/** Файлы одного проекта TypeScript - вместе: чужой проект процесс собирал бы зря. */
const projectOf = (file) => {
  const [root, name, src, part] = file.split('/')
  if (root === 'packages') return 'packages'
  if (root !== 'apps') return 'root'
  if (name === 'desktop') return src === 'src' && part === 'renderer' ? WINDOW : 'desktop'

  return name
}

/** Работа для процессов: линтер, имя части и её файлы. */
export const jobsOf = (files, { isWhole }) =>
  TOOLS.flatMap(({ tool, takes, rules }) => {
    const isRuleEdit = !isWhole && files.some((file) => rules.test(file))
    const own = (isRuleEdit ? allFiles() : files).filter((file) => takes.test(file))
    const parts = Map.groupBy(new Set(own), tool === 'eslint' ? projectOf : () => 'files')

    return [...parts].flatMap(([part, list]) => {
      const alive = list.filter((file) => existsSync(join(ROOT, file))).sort()
      const size = part === WINDOW ? WINDOW_CHUNK : CHUNK[tool]
      const count = Math.ceil(alive.length / size)

      return Array.from({ length: count }, (_, index) => ({
        tool,
        name: `${tool}${isRuleEdit ? ' (менялись правила, все файлы)' : ''}: ${part}${count > 1 ? ` ${index + 1}/${count}` : ''}`,
        files: alive.slice(index * size, (index + 1) * size),
      }))
    })
  })
