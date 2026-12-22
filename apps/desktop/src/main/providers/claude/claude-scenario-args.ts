import { EFFORT_LEVELS } from '@shared/conversation'
import { MODEL_NAME_PATTERN } from '@shared/panel-prefs'

import { cliPermissionMode } from '../../claude/cli/cli-args'
import type { CliFeatures } from '../../claude/cli/cli-features'
import { contextWindowArgs } from '../../claude/cli/context-window'
import type { SessionSpec } from '../../scenarios/engine/scenario-session'
import { instructionArgs } from './claude-instructions'

/** Что процессу даёт IDE сверх спецификации сессии. */
export type ScenarioLaunch = {
  /** Файл настроек уровня project (ADR 0242); null - уровень другой или файл не записался. */
  settingsFile: string | null
  /** Окно контекста, выбранное в Settings (ADR 0267); null - решает сам CLI. */
  contextWindow: number | null
}

/** Режимы, которые сценарий может дать карточке; manual - старое имя «спрашивать». */
const MODES = new Set(['acceptEdits', 'plan', 'bypassPermissions', 'auto'])

/**
 * Аргументы процесса головы или карточки: поток JSON в обе стороны, вопросы разрешения
 * управляющими запросами (без `--permission-prompt-tool stdio` CLI молча отказывает во всём,
 * что требует разрешения), брифинг одной строкой. Модель и усилие из файла сценария - только
 * если похожи на имя: аргумент с переводом строки или кавычкой резал бы команду. Слои
 * настроек - все, как у панели: процесс поднимается без `--setting-sources`, кроме задания с
 * уровнем инструкций ниже полного (ADR 0242, claude-instructions.ts). Окно контекста - флагом на
 * любом уровне: сохранённое человеком задания project и taskOnly не читают (ADR 0267).
 */
export const scenarioArgs = (
  spec: SessionSpec,
  features: CliFeatures,
  launch: ScenarioLaunch,
): string[] => {
  const mode = MODES.has(spec.permissionMode)
    ? spec.permissionMode
    : cliPermissionMode('default', features)
  const model = MODEL_NAME_PATTERN.test(spec.model) && !spec.model.startsWith('-') ? spec.model : ''
  const effort = EFFORT_LEVELS.find((level) => level === spec.effort)

  return [
    '-p',
    '--verbose',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--include-partial-messages',
    '--permission-prompt-tool',
    'stdio',
    '--append-system-prompt',
    spec.briefing.replace(/[\n\r"]/g, ' '),
    ...(spec.resume ? ['--resume', spec.sessionId] : ['--session-id', spec.sessionId]),
    '--permission-mode',
    mode,
    ...(features.allowSkipPermissions ? ['--allow-dangerously-skip-permissions'] : []),
    ...(model ? ['--model', model] : []),
    ...(effort ? ['--effort', effort] : []),
    ...contextWindowArgs(launch.contextWindow, features),
    // MCP у сессий сценария - только коннекторы IDE, как у панели (ADR 0029): ключ запуска
    // шлюза выдан на исходный проект, а не на папку worktree.
    '--strict-mcp-config',
    ...(spec.mcpConfig ? ['--mcp-config', spec.mcpConfig] : []),
    ...(spec.allowedTools?.length ? ['--allowedTools', spec.allowedTools.join(',')] : []),
    // Уровень инструкций задания (ADR 0242); полные - ничего не добавляют.
    ...instructionArgs(spec.instructions, launch.settingsFile),
  ]
}
