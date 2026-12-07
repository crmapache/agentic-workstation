import { randomUUID } from 'node:crypto'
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
import type { SecretAsk } from './secret-access'
import { SecretBook } from './secret-book'
import { SecretClipboard } from './secret-clipboard'
import { SecretPlaces } from './secret-places'
import type { SecretsLink } from './secrets-link'
import { SecretsService } from './secrets-service'

export type SecretsRuntime = {
  service: SecretsService
  access: SecretAccess
  book: SecretBook
  /** Вкладки панели поменялись: имя разговора для журнала и карточки «хочет подставить». */
  observe: (provider: ProviderId, state: AgentPanelState) => void
  /** Поднялись уведомления: «спрашивать каждый раз» - их карточкой. */
  connectInbox: (inbox: InboxService) => void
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

/** Карточка «ИИ хочет подставить секрет» с ответом, которого ждёт вызов. */
const askThrough =
  (inbox: InboxService): SecretAsk =>
  ({ caller, who, title, detail, reason }, signal) =>
    inbox.hold(
      blankItem({
        kind: 'permission',
        tone: 'attention',
        title: `${who} wants to use ${title}`,
        body:
          reason ?? `From the Vault: ${detail}. The AI does not see the value; the IDE puts it in.`,
        source: who,
        projectPath: caller.projectPath,
        tool: 'Vault',
        detail,
        requestId: `secret-${randomUUID()}`,
        actions: [
          action('allow', { id: 'allow-once', label: 'Allow once', value: 'once', primary: true }),
          action('allow', { id: 'allow-chat', label: 'Allow in this chat', value: 'chat' }),
          action('deny', { label: 'Deny' }),
        ],
      }),
      signal,
    )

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
  const names = new Map<string, string>()

  access.conversationName = (conversationId) => names.get(conversationId) ?? null
  setup.link.service = service
  setup.link.access = access

  return {
    service,
    access,
    book,
    observe: (provider, state) => {
      for (const conversation of state.conversations) {
        names.set(conversation.id, `${PROVIDER_LABELS[provider]} · ${conversation.title}`)
      }
    },
    connectInbox: (inbox) => {
      access.ask = askThrough(inbox)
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
      access.ask = null
      access.announce = null
      await secretClipboard.dispose()
      await book.flush()
    },
  }
}
