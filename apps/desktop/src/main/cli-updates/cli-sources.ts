import type { ProviderId } from '@shared/providers'

import type { CliSource } from './cli-subjects'
import type { VersionFeed } from './version-feeds'
import {
  npmFeed,
  jsonFeed,
  textFeed,
  agyPlatform,
  brewCaskFeed,
  claudeChannel,
  brewFormulaFeed,
} from './version-feeds'

/**
 * Откуда каждый CLI ставится и чем обновляется (ADR 0251) - по настоящему пути программы. Сверено
 * с установщиками самих CLI (декабрь 2026, Claude Code 2.1.331, Codex 0.179.0, OpenCode 2.3.2,
 * Kimi Code 2.7.0, Antigravity CLI 1.5.12): последняя версия - у того же источника, из которого
 * ставит установщик. winget и scoop не узнаются: их установщики CLI либо не обновляют, либо
 * обновляют не туда - о них молчим.
 */

/** Путь для сравнения: прямые слеши, нижний регистр (папки Windows и Homebrew так и пишутся). */
const flat = (path: string) => path.replace(/\\/g, '/').toLowerCase()

/** Каск Homebrew по пути программы (`/opt/homebrew/Caskroom/codex/0.179.0/…`); нет - пусто. */
const caskOf = (path: string) => /\/caskroom\/([^/]+)\//.exec(path)?.[1] ?? ''

/** Формула Homebrew по пути программы (`/opt/homebrew/Cellar/opencode/2.3.2/…`); нет - пусто. */
const formulaOf = (path: string) => /\/cellar\/([^/]+)\//.exec(path)?.[1] ?? ''

/** Ставит сам CLI своей командой. */
const selfUpdate = (
  name: string,
  args: readonly string[],
  latest: VersionFeed,
  settles = false,
): CliSource => ({
  latest,
  updater: { via: 'cli', args },
  command: [name, ...args].join(' '),
  ...(settles && { settles }),
})

/** Ставит Homebrew: каск или формула. */
const brewUpdate = (kind: 'cask' | 'formula', name: string, latest: VersionFeed): CliSource => {
  const args = kind === 'cask' ? ['upgrade', '--cask', name] : ['upgrade', name]

  return { latest, updater: { via: 'brew', args }, command: ['brew', ...args].join(' ') }
}

/**
 * Claude Code: родной установщик (`~/.local/share/claude/versions/…`, на Windows -
 * `~/.local/bin/claude.exe`) и npm - `claude update` по каналу из его настроек; каск Homebrew -
 * сам brew (`claude update` там только печатает команду).
 */
const claude = (path: string): CliSource | null => {
  const cask = caskOf(path)

  if (cask === 'claude-code' || cask === 'claude-code@latest') {
    return brewUpdate('cask', cask, brewCaskFeed(cask))
  }

  if (path.includes('/node_modules/@anthropic-ai/claude-code/')) {
    return selfUpdate('claude', ['update'], async (fetchText, installed) =>
      npmFeed('@anthropic-ai/claude-code', await claudeChannel())(fetchText, installed),
    )
  }

  if (/\/\.local\/(share\/claude\/versions\/|bin\/claude\.exe$)/.test(path)) {
    return selfUpdate('claude', ['update'], async (fetchText, installed) =>
      textFeed(`https://downloads.claude.ai/claude-code-releases/${await claudeChannel()}`)(
        fetchText,
        installed,
      ),
    )
  }

  return null
}

/**
 * Codex: npm (`codex update` ставит `npm install -g @openai/codex`), свой установщик (канал
 * `releases.openai.com`) и каск Homebrew - сам brew.
 */
const codex = (path: string): CliSource | null => {
  if (caskOf(path) === 'codex') return brewUpdate('cask', 'codex', brewCaskFeed('codex'))

  if (path.includes('/node_modules/@openai/codex/')) {
    return selfUpdate('codex', ['update'], npmFeed('@openai/codex'))
  }

  if (path.includes('/.codex/packages/standalone/') || path.includes('/programs/openai/codex/')) {
    return selfUpdate(
      'codex',
      ['update'],
      jsonFeed('https://releases.openai.com/codex/channels/latest', (body) => body['tag_name']),
    )
  }

  return null
}

/** Сервер версий OpenCode: что поставит `opencode upgrade` для npm, своего установщика и tap. */
const openCodeFeed =
  (distribution: 'npm' | 'homebrew'): VersionFeed =>
  (fetchText, installed) =>
    jsonFeed(
      `https://opencode.ai/update/api/latest/cli/${distribution}?current=${encodeURIComponent(installed)}`,
      (body) => body['version'],
    )(fetchText, installed)

/**
 * OpenCode: формула homebrew/core отстаёт от выпусков - её версия и сам brew; tap, npm
 * (`@opencode/cli`) и свой установщик (`~/.opencode/bin`) - `opencode upgrade` и его сервер версий.
 */
const opencode = (path: string): CliSource | null => {
  const formula = formulaOf(path)

  if (formula === 'opencode') return brewUpdate('formula', 'opencode', brewFormulaFeed('opencode'))
  if (formula === 'opencode-v2' || formula === 'opencode-beta') {
    return selfUpdate('opencode', ['upgrade'], openCodeFeed('homebrew'))
  }

  if (path.includes('/node_modules/@opencode/cli/') || path.includes('/.opencode/bin/')) {
    return selfUpdate('opencode', ['upgrade'], openCodeFeed('npm'))
  }

  return null
}

/**
 * Kimi Code: свой установщик (`~/.kimi-code/bin`) и npm - `kimi upgrade -y` (без -y и без
 * терминала он только печатает совет); новую программу он ставит на следующем запуске. Формула
 * Homebrew - сам brew.
 */
const kimi = (path: string): CliSource | null => {
  if (formulaOf(path) === 'kimi-code') {
    return brewUpdate('formula', 'kimi-code', brewFormulaFeed('kimi-code'))
  }

  if (path.includes('/node_modules/@moonshot-ai/kimi-code/')) {
    return selfUpdate('kimi', ['upgrade', '-y'], npmFeed('@moonshot-ai/kimi-code'), true)
  }

  if (path.includes('/.kimi-code/bin/')) {
    return selfUpdate(
      'kimi',
      ['upgrade', '-y'],
      textFeed('https://code.kimi.com/kimi-code/latest'),
      true,
    )
  }

  return null
}

/** Сервер обновлений Antigravity CLI: манифест платформы, его `version` ставит `agy update`. */
const AGY_UPDATER = 'https://antigravity-cli-auto-updater-974169037036.us-central1.run.app'

/**
 * Antigravity CLI: установщик Google (`~/.local/bin/agy`, на Windows `%LOCALAPPDATA%\agy\bin`) -
 * `agy update`; каск Homebrew ставит в bin обёртку-скрипт, а не ссылку, - по ней и узнаётся.
 */
const antigravity = (path: string): CliSource | null => {
  if (
    caskOf(path) === 'antigravity-cli' ||
    /^(\/opt\/homebrew|\/usr\/local|\/home\/linuxbrew\/\.linuxbrew)\/bin\/agy$/.test(path)
  ) {
    return brewUpdate('cask', 'antigravity-cli', brewCaskFeed('antigravity-cli'))
  }

  if (/\/\.local\/bin\/agy$|\/agy\/bin\/agy\.exe$/.test(path)) {
    return selfUpdate(
      'agy',
      ['update'],
      jsonFeed(`${AGY_UPDATER}/manifests/${agyPlatform()}.json`, (body) => body['version']),
    )
  }

  return null
}

/**
 * Источник обновлений по провайдеру и пути его программы (ссылки уже раскрыты). Таблицей по всем
 * провайдерам (ADR 0093): новый без строки не соберётся.
 */
export const CLI_SOURCES: Record<ProviderId, (realBinary: string) => CliSource | null> = {
  claude: (path) => claude(flat(path)),
  codex: (path) => codex(flat(path)),
  antigravity: (path) => antigravity(flat(path)),
  kimi: (path) => kimi(flat(path)),
  opencode: (path) => opencode(flat(path)),
}
