import { relative } from 'node:path'

import { attachmentIdIn, attachmentLink } from '@shared/attachments'

import { ArgumentError } from '../connectors/kinds/native-tools'
import { foreignFiles, setsFilesByScript } from './attachment-args'
import type { AttachmentGuard } from './attachment-guard'
import type { AttachmentService } from './attachment-service'
import type { ShelfEntry } from './attachment-shelf'

/** Чей вызов: проект и разговор процесса провайдера. */
export type AttachmentCaller = { projectPath: string; conversationId: string | null }

/** Как приложить файл там, где модель пошла в обход. */
export const HOW_TO_ATTACH =
  'In this project only checked files leave the computer: check_file (Agentic Workstation connector) puts a copy on the shelf and has it checked, then attach that copy with upload in the browser or attach_file on screen.'

/**
 * Файлы одного процесса провайдера в проекте с замком (ADR 0302): что ему можно приложить. Проект без
 * замка такого стола не получает вовсе (AttachmentLink.deskFor).
 */
export class AttachmentDesk {
  constructor(
    private readonly ready: () => AttachmentService,
    private readonly caller: AttachmentCaller,
  ) {}

  check(
    path: string,
    what: string,
    recipient: string,
    signal: AbortSignal | undefined,
  ): Promise<ShelfEntry> {
    return this.ready().check({ ...this.caller, path, what, recipient, signal })
  }

  list(): ShelfEntry[] {
    return this.ready().shelf.of(this.caller.projectPath)
  }

  pathOf(entry: ShelfEntry): string {
    return this.ready().shelf.pathOf(entry)
  }

  /** Первая страница файла картинкой - модели: пусть и сама увидит, что прикладывает. Нет - null. */
  pictureOf(entry: ShelfEntry): Promise<string | null> {
    return this.ready().shelf.pageOf(entry.id)
  }

  /**
   * Копии по ссылкам, id, пути на полке или имени - проверенные и нетронутые. Любая другая - отказ, и
   * ни одного файла: приложить половину хуже, чем ни одного.
   */
  async take(files: readonly string[]): Promise<ShelfEntry[]> {
    const entries: ShelfEntry[] = []

    for (const file of files) {
      const entry = this.find(file)

      if (!entry) throw new ArgumentError(`"${file}" is not on the shelf. ${HOW_TO_ATTACH}`)
      if (entry.status !== 'ready') {
        throw new ArgumentError(
          `${entry.name} did not pass the check: ${entry.verdict} Attach the right file, or ask the user: they can allow this one on its card in the chat.`,
        )
      }
      if (!(await this.ready().shelf.isIntact(entry))) {
        throw new ArgumentError(
          `The shelf copy of ${entry.name} is gone or changed. Check the file again with check_file.`,
        )
      }

      entries.push(entry)
    }

    return entries
  }

  /**
   * Копии для отправки сообщения: их карточки человек видел до своего последнего слова. Без этого
   * «отправь» относилось бы к файлу, которого он не видел. Прогон без человека (задание, сценарий)
   * отправляет по своим инструкциям: видеть карточку там некому.
   */
  async takeApproved(files: readonly string[]): Promise<ShelfEntry[]> {
    const entries = await this.take(files)
    const { conversationId } = this.caller

    if (!entries.length || !conversationId) return entries

    const word = await this.ready().lastWord(conversationId)

    if (word === 'nobody') return entries

    const unseen = entries.filter(
      (entry) => entry.conversationId !== conversationId || word === null || word <= entry.shownAt,
    )

    if (unseen.length) {
      throw new ArgumentError(
        `The user has not seen ${unseen.map(({ name }) => name).join(', ')} yet: the card came after their last message. Nothing was sent. Show them the text and name the files, end your turn, and send after they say so.${
          unseen.some((entry) => entry.conversationId !== conversationId)
            ? ' A file checked in another chat needs check_file here first: its card appears in this chat.'
            : ''
        }`,
      )
    }

    return entries
  }

  /** Можно ли сейчас вставлять из буфера: файл или картинка в нём ушли бы мимо проверки. */
  async pasteRefusal(): Promise<string | null> {
    const { files, image } = await this.ready().clipboard()
    const foreign = files.filter((file) => !this.isReady(file))

    if (!foreign.length && !image) return null

    return `The clipboard holds ${foreign.length ? foreign.join(', ') : 'a picture'}, so pasting would attach it unchecked. ${HOW_TO_ATTACH}`
  }

  /** Чужой коннектор (Playwright, Slack, свой MCP) получает файл не с полки - отказ словами. */
  async refuseForeign(tool: string, args: Record<string, unknown>): Promise<string | null> {
    if (setsFilesByScript(args)) {
      return `This script would attach files by itself. ${HOW_TO_ATTACH} Other tools take the path of the copy that check_file returns.`
    }

    const files = await foreignFiles(tool, args, this.caller.projectPath)
    const foreign = files.filter((file) => !this.isReady(file))

    return foreign.length
      ? `${foreign.join(', ')} is not a checked file. ${HOW_TO_ATTACH} This tool takes the path of the copy that check_file returns.`
      : null
  }

  private isReady(path: string): boolean {
    return this.find(path)?.status === 'ready'
  }

  /** Запись этого проекта по ссылке, id, пути копии или имени; одно имя у двух - последняя. */
  private find(file: string): ShelfEntry | null {
    const wanted = file.trim()
    const id = attachmentIdIn(wanted) ?? wanted
    const entries = this.list()

    return (
      entries.find((entry) => entry.id === id) ??
      entries.find((entry) => isSamePath(this.pathOf(entry), wanted)) ??
      entries.findLast((entry) => entry.name === wanted.normalize('NFC')) ??
      null
    )
  }
}

const isSamePath = (path: string, other: string): boolean => relative(path, other) === ''

/** Запись полки для модели: чем её назвать в инструментах и что о ней известно. */
export const entryView = (entry: ShelfEntry, path: string) => ({
  file: attachmentLink(entry.id),
  name: entry.name,
  what: entry.what,
  recipient: entry.recipient,
  status: entry.status,
  verdict: entry.verdict,
  ...(entry.isAllowedByPerson && { allowedByUser: true }),
  ...(entry.status === 'ready' && { path }),
})

/**
 * Связь коннекторов с полкой (ADR 0302), как у хранилища секретов: замок известен сразу, а сама
 * проверка поднимается позже коннекторов. До неё в проекте с замком файлы не прикладываются вовсе.
 */
export class AttachmentLink {
  service: AttachmentService | null = null

  constructor(readonly guard: AttachmentGuard) {}

  /** Стол файлов процесса; проект без замка - null. */
  deskFor(caller: AttachmentCaller | null | undefined): AttachmentDesk | null {
    if (!caller || !this.guard.covers(caller.projectPath)) return null

    const { projectPath, conversationId } = caller

    return new AttachmentDesk(
      () => {
        if (!this.service) {
          throw new ArgumentError('The IDE is starting or closing. Try again in a moment.')
        }

        return this.service
      },
      { projectPath, conversationId },
    )
  }
}
