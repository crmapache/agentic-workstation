import { join, extname } from 'node:path'

import { shell } from 'electron'

import type { AttachmentGuardState } from '@shared/attachments'
import type { UserFeedItem } from '@shared/conversation-feed'
import { PROVIDER_IDS } from '@shared/providers'

import type { ConnectorsService } from '../connectors/connectors-service'
import { SystemFileClipboard } from '../fs/file-clipboard'
import { broadcast } from '../ipc/broadcast'
import type { AskProvider } from '../providers/ask-provider'
import type { ServiceAiService } from '../service-ai/service-ai-service'
import type { PanelRegistry } from '../agents/panel/panel-registry'
import { previewOf } from './attachment-preview'
import { AttachmentService } from './attachment-service'
import type { LastWord } from './attachment-service'
import { AttachmentShelf } from './attachment-shelf'

/** Что окну нужно от файлов, которые ИИ прикладывает людям (ADR 0302). */
export type AttachmentsRuntime = {
  service: AttachmentService
  guard: () => AttachmentGuardState
  setGuard: (projectPath: string, isOn: boolean) => Promise<AttachmentGuardState>
  open: (id: string) => Promise<void>
}

/**
 * Что открывается своей программой: документы, таблицы, картинки, звук и видео. Остальное - скрипт,
 * программа, страница с кодом - от двойного щелчка выполнилось бы, поэтому показывается в папке.
 */
const OPENS_SAFELY = new Set(
  'pdf doc docx odt rtf txt md csv tsv xls xlsx ods ppt pptx odp pages numbers key png jpg jpeg gif webp heic bmp tif tiff mp3 m4a wav ogg mp4 mov m4v webm'
    .split(' ')
    .map((extension) => `.${extension}`),
)

/**
 * Последние слова человека в разговоре панели. Вопрос заданию, сценарию и поручению - без вкладки:
 * там их ждать не от кого. Продолжение, которое панель написала сама, - не слова человека.
 */
const lastWordIn = async (panels: PanelRegistry, conversationId: string): Promise<LastWord> => {
  const panel = PROVIDER_IDS.map((id) => panels.find(id)).find((one) =>
    one?.getState().conversations.some(({ id }) => id === conversationId),
  )

  if (!panel) return 'nobody'

  const { items } = await panel.getFeed(conversationId)
  const said = items.findLast(
    (item): item is UserFeedItem => item.kind === 'user' && item.auto === undefined,
  )

  return said && said.time > 0 ? said.time : null
}

/**
 * Проверка файлов поднимается вместе с возможностями IDE и встаёт в связь коннекторов: замок проектов
 * там известен раньше, и до этой минуты в закрытом проекте файлы не прикладываются.
 */
export const startAttachments = async (setup: {
  dataDir: string
  connectors: ConnectorsService
  panels: PanelRegistry
  serviceAi: ServiceAiService
  ask: AskProvider
}): Promise<AttachmentsRuntime> => {
  const link = setup.connectors.attachments
  const clipboard = new SystemFileClipboard()
  const shelf = await AttachmentShelf.open(join(setup.dataDir, 'attachments'))
  const service = new AttachmentService({
    shelf,
    ask: setup.ask,
    choice: () => setup.serviceAi.value,
    vault: () => setup.connectors.secrets.scrub(),
    preview: previewOf,
    lastWord: (conversationId) => lastWordIn(setup.panels, conversationId),
    clipboard: () => clipboard.read(),
    now: () => Date.now(),
  })

  link.service = service

  return {
    service,
    guard: () => link.guard.value,
    setGuard: async (projectPath, isOn) => {
      if (await link.guard.set(projectPath, isOn)) {
        broadcast('attachments:guardChanged', link.guard.value)
        setup.connectors.words.filesGuarded()
      }

      return link.guard.value
    },
    open: async (id) => {
      const entry = shelf.find(id)

      if (!entry) return

      const path = shelf.pathOf(entry)

      if (OPENS_SAFELY.has(extname(path).toLowerCase())) await shell.openPath(path)
      else shell.showItemInFolder(path)
    },
  }
}
