import type { SlashCommand } from '@shared/claude'
import { GAUGE_VIVID_FULL } from '@shared/claude-prefs'
import type { UsageWindow, AccountUsage } from '@shared/claude-usage'
import type { GitPullRequest } from '@shared/git'

/**
 * Факты проекта для телефона - сообщения панели ACC, которые не относятся ни к одному
 * разговору: ветка и PR (обзор первого экрана), команды для «/», лимиты подписки,
 * модели, добавленные руками, язык и цвет шкал, файлы для «@» (пути от корня проекта).
 * Путь проекта на диске среди них не бывает никогда.
 */

/** Ветка и PR одним сообщением: телефон заменяет факт целиком, половины прыгали бы. */
export const projectFact = (branch: string, pullRequest: GitPullRequest | null): string =>
  JSON.stringify({
    type: 'project',
    gitBranch: branch,
    pullRequest: pullRequest ? `#${pullRequest.number}` : '',
    pullRequestUrl: pullRequest?.url ?? '',
  })

export const commandsFact = (commands: readonly SlashCommand[]): string =>
  JSON.stringify({ type: 'commands', commands: commands.map((command) => command.name) })

export const commandHintsFact = (commands: readonly SlashCommand[]): string =>
  JSON.stringify({
    type: 'commandHints',
    hints: Object.fromEntries(
      commands.map((command) => [
        command.name,
        { description: command.description, argumentHint: command.argumentHint },
      ]),
    ),
  })

export const customModelsFact = (models: readonly string[]): string =>
  JSON.stringify({ type: 'customModels', models })

/**
 * Язык панели. Интерфейс IDE только английский и выбора языка в ней нет: «не выбран» и
 * язык IDE - английский. Без этого факта телефон говорил бы языком другой спаренной машины.
 */
export const localeFact = (): string =>
  JSON.stringify({ type: 'locale', language: '', ideLanguage: 'en' })

/**
 * Сколько цвета у шкал (prefs.gaugeVivid). on - для телефона старше числа: «спокойно» с
 * середины шкалы, как в ACC.
 */
export const calmColorsFact = (vivid: number): string =>
  JSON.stringify({ type: 'calmColors', vivid, on: vivid < GAUGE_VIVID_FULL / 2 })

/** Сколько путей в подсказке «@» (ClaudeFileSearch.LIMIT в ACC): дальше её фильтрует телефон. */
export const PHONE_FILE_ENTRIES = 4_000

/**
 * Пути для подсказки «@» на телефоне: файлы проекта (те же, что у «Поиска везде») и папки
 * над ними - папка встаёт перед первым своим файлом, со слэшем в конце, как обход диска в
 * ACC: на телефоне это чип папки.
 */
export const phoneFileEntries = (paths: readonly string[]): string[] => {
  const entries: string[] = []
  const dirs = new Set<string>()

  for (const path of paths) {
    const parts = path.split('/')

    for (let depth = 1; depth < parts.length; depth += 1) {
      const dir = `${parts.slice(0, depth).join('/')}/`

      if (!dirs.has(dir)) {
        dirs.add(dir)
        entries.push(dir)
      }
    }

    entries.push(path)

    if (entries.length >= PHONE_FILE_ENTRIES) break
  }

  return entries.slice(0, PHONE_FILE_ENTRIES)
}

export const filesFact = (paths: readonly string[]): string =>
  JSON.stringify({ type: 'files', files: phoneFileEntries(paths) })

const windowOf = (window: UsageWindow | undefined) =>
  window && {
    percent: Math.round(window.percent),
    resets: window.resetsAt ? new Date(window.resetsAt).toISOString() : '',
  }

/** Лимиты аккаунта словами панели ACC: пять часов, неделя и недели отдельных моделей. */
export const usageFact = (account: string, usage: AccountUsage | undefined): string | null => {
  if (!usage) return null

  const whole = usage.windows.filter((window) => !window.model)
  const session = windowOf(whole.find((window) => window.group === 'session'))
  const week = windowOf(whole.find((window) => window.group === 'weekly'))
  const models = usage.windows
    .filter((window) => window.model)
    .map((window) => ({ label: window.model, ...windowOf(window) }))

  return JSON.stringify({
    type: 'usage',
    account,
    ...(session && { session }),
    ...(week && { week }),
    models,
  })
}
