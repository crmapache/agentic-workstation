import { ToolOutput, NativeSource } from '../native-tools'
import type { NativeTool } from '../native-tools'
import { toolJson } from '../../connector-source'
import type { AttachmentLink } from '../../../attachments/attachment-desk'
import { BrowserAgent } from '../../../browser/browser-agent'
import { BrowserChecks } from '../../../browser/browser-checks'
import type { BrowserChecksLink } from '../../../browser/browser-checks'
import { BrowserError } from '../../../browser/browser-error'
import type { HubPort } from '../../../browser/browser-hub'
import type { BrowserLive } from '../../../browser/browser-live'
import type { ProfileOpening } from '../../../browser/chrome-profiles'
import type { LiveTalk } from '../../../browser/live-talk'
import { KeyComboError } from '../../../browser/page-keys'
import { SecretError } from '../../../secrets/secret-access'
import type { SecretsLink } from '../../../secrets/secrets-link'
import { agentCall } from './browser-args'
import { BROWSER_INPUT_TOOLS } from './browser-input-tools'
import { BROWSER_PAGE_TOOLS } from './browser-page-tools'
import { BROWSER_READ_TOOLS } from './browser-read-tools'
import { BROWSER_SEND_TOOLS } from './browser-send-tools'
import { BROWSER_STEPS_TOOL } from './browser-steps'

/**
 * Заметки сессии (страница не дала уйти, Chrome забрал вкладку у отладчика) - к ответу
 * инструмента: модель узнаёт о них тем же ходом. Отказ получает их в свой текст: часто они и
 * есть его причина. Пока вызов идёт, вкладки сессии не отдыхают (BrowserAgent.during).
 */
const withNotes = (tool: NativeTool<BrowserAgent>): NativeTool<BrowserAgent> => ({
  ...tool,
  run: async (args, agent, call) => {
    let value: unknown

    try {
      value = await agent.during(agentCall(call), () => tool.run(args, agent, call))
    } catch (error) {
      const notes = agent.takeNotes(agentCall(call))

      if (!notes.length || !(error instanceof BrowserError)) throw error

      throw new BrowserError(error.code, [error.message, ...notes].join('\n'))
    }

    const notes = agent.takeNotes(agentCall(call))

    if (!notes.length) return value

    const result = value instanceof ToolOutput ? value.result : toolJson(value)

    return new ToolOutput({
      ...result,
      content: [...result.content, ...notes.map((text) => ({ type: 'text' as const, text }))],
    })
  },
})

/**
 * Инструменты сервера browser-chrome (ADR 0040): чтение - профили, вкладки, снимок,
 * картинка, консоль; запись - вкладки, переходы, мышь и клавиатура, ожидание, выражение,
 * конец работы; отправка (выключена, пока не включит человек) - загрузка файла на сайт и send:
 * сообщение людям уходит только им, со сверкой текста, вложений и переписки (ADR 0240).
 */
export const BROWSER_TOOLS: readonly NativeTool<BrowserAgent>[] = [
  ...BROWSER_READ_TOOLS,
  ...BROWSER_PAGE_TOOLS,
  ...BROWSER_INPUT_TOOLS,
  ...BROWSER_SEND_TOOLS,
  BROWSER_STEPS_TOOL,
].map(withNotes)

/** Ошибки браузера и разбора клавиш модели полезны текстом: она поправит вызов. */
const BROWSER_EXPLAINABLE = [BrowserError, KeyComboError, SecretError]

/**
 * Источник коннектора Browser: один на коннектор, сессии внутри - по разговорам. Конец
 * процесса разговора ждёт его следующий процесс, закрытый разговор и выключение или удаление
 * коннектора закрывают сессии сразу. Ход кончился и фоновой работы нет - закрываются вкладки,
 * которые агент открыл и не оставил человеку (ADR 0273).
 */
export const createBrowserSource = (
  hub: HubPort,
  projectProfile: (projectPath: string) => string | null = () => null,
  openProfile?: (name: string) => Promise<ProfileOpening>,
  secrets: SecretsLink | null = null,
  checks: { link: BrowserChecksLink; usable: (projectPath: string) => boolean } | null = null,
  bridge: { talk?: LiveTalk | undefined; live?: BrowserLive | undefined } = {},
  attachments?: AttachmentLink | null,
): NativeSource<BrowserAgent> => {
  const agent = new BrowserAgent(hub, { projectProfile, openProfile, ...bridge })
  // Проверки заданий читают вкладки тем же агентом (ADR 0241): его сессии и сводка расширению.
  const reader = checks && new BrowserChecks(agent, checks.usable)

  if (reader) checks.link.attach(reader)

  return new NativeSource(BROWSER_TOOLS, agent, BROWSER_EXPLAINABLE, {
    release: (launch) => agent.release(launch),
    idle: (conversationId) => agent.idle(conversationId),
    endConversation: (conversationId) => agent.endConversation(conversationId),
    dispose: () => {
      if (reader) checks.link.detach(reader)

      return agent.dispose()
    },
    secrets,
    attachments,
  })
}
