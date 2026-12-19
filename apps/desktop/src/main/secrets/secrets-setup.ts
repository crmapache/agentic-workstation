import { join } from 'node:path'

import { clipboard } from 'electron'

import type { AgentPanelState } from '@shared/conversation'
import type { ProviderId } from '@shared/providers'

import { action, blankItem } from '../inbox/inbox-items'
import type { InboxService } from '../inbox/inbox-service'
import { broadcast } from '../ipc/broadcast'
import { ELECTRON_CIPHER } from '../storage/electron-cipher'
import { Vault } from '../storage/vault'
import type { WorkspaceService } from '../workspace/workspace-service'
import { writeConcealed } from './mac-pasteboard'
import { SecretAccess } from './secret-access'
import { askThrough, confirmThrough } from './secret-ask'
import type { SecretQuestions } from './secret-ask'
import { SecretBook } from './secret-book'
import { SecretClipboard } from './secret-clipboard'
import { SecretEdits } from './secret-edits'
import { SecretPlaces } from './secret-places'
import type { SecretsLink } from './secrets-link'
import { SecretsService } from './secrets-service'

export type SecretsRuntime = {
  service: SecretsService
  access: SecretAccess
  book: SecretBook
  /** Вкладки панели поменялись: имя разговора для журнала и карточки «хочет подставить». */
  observe: (provider: ProviderId, state: AgentPanelState) => void
  /** Поднялись уведомления: «спрашивать каждый раз» и правка записи ИИ - их карточкой. */
  connectInbox: (inbox: InboxService) => void
  /**
   * Кто ещё показывает вопросы хранилища, пока карточка ждёт: капсула Computer Use (ADR 0173).
   * Ставит тот, кто знает оба (ide-features).
   */
  questions: SecretQuestions | null
  shutdown: () => Promise<void>
}

/** Провайдер словами журнала: кто подставлял секрет. */
const PROVIDER_LABELS: Record<ProviderId, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  antigravity: 'Antigravity',
  kimi: 'Kimi Code',
  opencode: 'Open models',
}

/** Буфер мака - с пометкой «скрытое»; Windows и сбой пометки - обычный текст Electron. */
const SYSTEM_CLIPBOARD = {
  write: async (text: string) => {
    if (process.platform !== 'darwin' || !writeConcealed(text)) await clipboard.writeText(text)
  },
  readText: () => clipboard.readText(),
  clear: () => clipboard.clear(),
}

/**
 * Хранилище секретов (ADR 0168): книга в своём зашифрованном файле, сервис окна и доступ ИИ.
 * Поднимается до трекера: облако синхронизирует обе книги одним заходом (cloud-books.ts).
 */
export const startSecrets = async (setup: {
  dataDir: string
  workspace: WorkspaceService
  link: SecretsLink
}): Promise<SecretsRuntime> => {
  const book = SecretBook.load(
    await Vault.load(join(setup.dataDir, 'secrets.vault'), ELECTRON_CIPHER),
  )
  const projects = () => setup.workspace.getState().projects
  const places = new SecretPlaces(() => projects().find((project) => project.home)?.rootPath ?? '')
  const secretClipboard = new SecretClipboard(SYSTEM_CLIPBOARD)
  const service = new SecretsService({
    book,
    places,
    clipboard: secretClipboard,
    openProjects: () => projects().map((project) => project.rootPath),
    onView: (view) => broadcast('secrets:changed', view),
  })
  const access = new SecretAccess(service)
  const edits = new SecretEdits(access, service)
  const names = new Map<string, string>()

  access.conversationName = (conversationId) => names.get(conversationId) ?? null
  setup.link.service = service
  setup.link.access = access
  setup.link.edits = edits

  const runtime: SecretsRuntime = {
    service,
    access,
    book,
    questions: null,
    observe: (provider, state) => {
      for (const conversation of state.conversations) {
        names.set(conversation.id, `${PROVIDER_LABELS[provider]} · ${conversation.title}`)
      }
    },
    connectInbox: (inbox) => {
      access.ask = askThrough(inbox, () => runtime.questions)
      edits.confirm = confirmThrough(inbox)
      access.announce = (caller, who, title) =>
        inbox.post(
          blankItem({
            kind: 'message',
            tone: 'attention',
            title: `${who} asks you to fill in “${title}” in the Vault`,
            body: 'Open Vault (the key icon under the bell) and type the values there. The AI uses them without seeing them, and they never go through the chat.',
            source: who,
            projectPath: caller.projectPath,
            actions: [action('dismiss', { primary: true })],
          }),
        )
    },
    shutdown: async () => {
      setup.link.access = null
      setup.link.edits = null
      access.ask = null
      edits.confirm = null
      access.announce = null
      await secretClipboard.dispose()
      await book.flush()
    },
  }

  return runtime
}
