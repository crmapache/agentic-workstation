import { homedir } from 'node:os'
import { join } from 'node:path'

import { app, dialog } from 'electron'
import type { BrowserWindow } from 'electron'

import type {
  CommandHint,
  AttachmentPath,
  ImproveOutcome,
  ImproveRequest,
} from '@shared/claude-draft'
import type { SettingSources } from '@shared/claude-prefs'

import type { ClaudeCli } from '../cli/cli-locator'
import { claudeHome } from '../history/transcript-paths'
import { describePaths } from './attachment-paths'
import { scanShelves } from './command-scan'
import { commandShelves } from './command-shelves'
import { PASTED_DIR_NAME, PASTED_MAX_BYTES } from './composer.constants'
import { pastedName, sweepPasted, writePasted } from './pasted-files'
import { improvePrompt } from './prompt-improver'

/** Что инструментам поля нужно от сервиса разговоров. */
export type ComposerHost = {
  cli: () => Promise<ClaudeCli | null>
  isTrusted: (projectPath: string) => Promise<boolean>
  /** Своя инструкция кнопки «улучшить промпт» из Settings; пусто - встроенная. */
  improveInstructions: () => string
  /** Слои настроек проекта (Settings sources) - те же, с которыми поднимаются разговоры. */
  settingSources: (projectPath: string) => SettingSources
}

/**
 * Всё, что полю ввода нужно от машины, но не от разговора: переписать черновик, найти
 * команды на диске, выбрать и описать вложения, записать вставленное из буфера.
 */
export class ComposerTools {
  constructor(private readonly host: ComposerHost) {}

  async improve(projectPath: string, request: ImproveRequest): Promise<ImproveOutcome> {
    const cli = await this.host.cli()

    if (!cli) return { ok: false, reason: 'cli-not-found' }

    // Настройки проекта решают, куда идёт запрос, но в недоверенной папке CLI не стартует.
    const cwd = (await this.host.isTrusted(projectPath)) ? projectPath : homedir()
    const sources = this.host.settingSources(projectPath)

    return improvePrompt(cli, { cwd, sources }, request, this.host.improveInstructions())
  }

  async commands(projectPath: string): Promise<CommandHint[]> {
    return scanShelves(await commandShelves(projectPath, await claudeHome()))
  }

  describe(projectPath: string, paths: readonly string[]): Promise<AttachmentPath[]> {
    return describePaths(projectPath, paths)
  }

  /** Системный выбор: файлы, картинки и папки разом, от папки проекта. */
  async pick(window: BrowserWindow | null, projectPath: string): Promise<AttachmentPath[]> {
    const options = {
      defaultPath: projectPath,
      properties: ['openFile', 'openDirectory', 'multiSelections'] as Array<
        'openFile' | 'openDirectory' | 'multiSelections'
      >,
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)

    return result.canceled ? [] : this.describe(projectPath, result.filePaths)
  }

  /** Байты из буфера - файлом в каталоге IDE; заодно метётся старое. */
  async savePasted(name: string, base64: string): Promise<string | null> {
    const bytes = Buffer.from(base64, 'base64')

    if (bytes.length === 0 || bytes.length > PASTED_MAX_BYTES) return null

    const dir = join(app.getPath('userData'), PASTED_DIR_NAME)

    await sweepPasted(dir, Date.now())

    return writePasted(dir, pastedName(name, new Date()), bytes).catch((error: unknown) => {
      console.warn('[claude] вставленный файл не записался:', error)

      return null
    })
  }
}
