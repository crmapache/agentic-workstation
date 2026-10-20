import type { BrowserWindow, OpenDialogOptions } from 'electron'
import { app, net, dialog } from 'electron'

import type { ClaudeService } from '../claude-service'
import { locateClaudeCli } from '../cli/cli-locator'
import { openExternalWeb } from '../../window/open-external'
import { FeedbackDesk } from './feedback-desk'
import { FEEDBACK_TIMEOUT_MS } from './feedback.constants'

const PLATFORM_NAMES: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'macOS',
  win32: 'Windows',
  linux: 'Linux',
}

const osLine = () =>
  `${PLATFORM_NAMES[process.platform] ?? process.platform} ${process.getSystemVersion()} - ${process.arch}`

/** Только файлы, несколько разом: папку приложить нельзя, и предлагать её - звать отказ. */
const PICK_OPTIONS: OpenDialogOptions = { properties: ['openFile', 'multiSelections'] }

/**
 * Стол обратной связи, подключённый к Electron: системный диалог, лента разговоров,
 * настройки панели (почта), сеть Chromium. Запрос идёт через net.fetch, а не fetch Node:
 * так он берёт прокси и сертификаты системы, без которых в компании он падал бы так, будто
 * лежит сервис.
 */
export const createFeedbackDesk = (
  claude: ClaudeService,
  getWindow: () => BrowserWindow | null,
): FeedbackDesk =>
  new FeedbackDesk({
    pickFiles: async () => {
      const window = getWindow()
      const result = window
        ? await dialog.showOpenDialog(window, PICK_OPTIONS)
        : await dialog.showOpenDialog(PICK_OPTIONS)

      return result.canceled ? [] : result.filePaths
    },
    feedItems: async (conversationId) => (await claude.runtime(conversationId).getFeed()).items,
    rememberEmail: (email) => void claude.setPrefs({ feedbackEmail: email }),
    locateCli: locateClaudeCli,
    system: {
      appVersion: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      os: osLine(),
    },
    post: async ({ url, headers, body }) => {
      const response = await net.fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(FEEDBACK_TIMEOUT_MS),
      })

      // Тело ответа не нужно - только код; непрочитанное держало бы соединение.
      void response.body?.cancel().catch(() => undefined)

      return response.status
    },
    openExternal: openExternalWeb,
    env: process.env,
  })
