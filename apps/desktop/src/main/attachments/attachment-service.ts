import { stat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, isAbsolute } from 'node:path'

import type { AttachmentCard } from '@shared/attachments'
import { localMoment } from '@shared/local-time'
import type { ServiceAi } from '@shared/service-ai'
import { MINUTE_MS } from '@shared/time-units'

import type { AskProvider } from '../providers/ask-provider'
import { judgingModel } from '../service-ai/service-ai-model'
import { ArgumentError } from '../connectors/kinds/native-tools'
import { checkPrompt, parseVerdict, VERDICT_SCHEMA } from './attachment-check'
import type { Verdict } from './attachment-check'
import type { FilePreview } from './attachment-preview'
import { secretIn, isSecretName } from './attachment-secrets'
import type { ShelfEntry, AttachmentShelf } from './attachment-shelf'
import { readFileText } from './attachment-text'

const CHECK_MS = 3 * MINUTE_MS

/** Последние слова человека в разговоре: время (не знаем - null); разговор без человека - 'nobody'. */
export type LastWord = number | null | 'nobody'

/** Что проверке нужно от IDE. */
export type AttachmentHost = {
  shelf: AttachmentShelf
  ask: AskProvider
  choice: () => ServiceAi
  /** Маска значений хранилища секретов (ADR 0168); секретов нет - null. */
  vault: () => RegExp | null
  preview: (path: string) => Promise<FilePreview | null>
  /** Когда человек в последний раз писал в этот разговор. */
  lastWord: (conversationId: string) => Promise<LastWord>
  /** Что в системном буфере: файлы путями и есть ли картинка. */
  clipboard: () => Promise<{ files: string[]; image: boolean }>
  now: () => number
}

export type CheckRequest = {
  path: string
  what: string
  recipient: string
  projectPath: string
  conversationId: string | null
  signal: AbortSignal | undefined
}

const same = (a: string, b: string): boolean =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

/** Настоящий путь файла: «~» раскрыт, ссылки пройдены. Не файл - отказ словами модели. */
const realFile = async (path: string): Promise<{ path: string; modified: number }> => {
  const full = path.startsWith('~/') ? join(homedir(), path.slice(2)) : path

  if (!isAbsolute(full)) throw new ArgumentError('"path" must be an absolute path of a file.')

  const real = await realpath(full).catch(() => null)
  const info = real ? await stat(real) : null

  if (!real || !info) throw new ArgumentError(`There is no file at ${path}.`)
  if (!info.isFile()) {
    throw new ArgumentError(`${path} is not a file. To send a folder, make a zip of it first.`)
  }

  return { path: real, modified: info.mtimeMs }
}

/**
 * Проверка файлов, которые ИИ прикладывает людям (ADR 0302): копия встаёт на полку, секреты
 * отсекаются сразу, а тот ли это файл, решает другой ИИ - служебный, без разговора. Последнее слово -
 * у человека: он видит карточку и может разрешить то, что проверяющий не пропустил.
 */
export class AttachmentService {
  constructor(private readonly host: AttachmentHost) {}

  get shelf(): AttachmentShelf {
    return this.host.shelf
  }

  lastWord(conversationId: string): Promise<LastWord> {
    return this.host.lastWord(conversationId)
  }

  clipboard(): Promise<{ files: string[]; image: boolean }> {
    return this.host.clipboard()
  }

  /** Проверить файл. Тот же файл теми же словами второй раз не спрашивается: ответ уже есть. */
  async check(request: CheckRequest): Promise<ShelfEntry> {
    const { shelf, now } = this.host
    const source = await realFile(request.path)

    // Имя говорит само: копию ключей не делаем вовсе.
    if (isSecretName(source.path)) throw refusedSecret(`${request.path} holds keys or passwords.`)

    const taken = await shelf.take(source.path)

    try {
      const read = await readFileText(shelf.pathOf(taken))
      const secret = secretIn(
        { name: taken.name, members: read.members, text: `${read.text}\n${read.inside}` },
        this.host.vault(),
      )

      if (secret) throw refusedSecret(secret)

      const known = this.known(request, taken)

      if (known) {
        await shelf.discard(taken.id)

        return await this.shownHere(known, request.conversationId)
      }

      const preview = await this.host.preview(shelf.pathOf(taken))

      if (preview) await shelf.keepPreview(taken.id, preview)

      const { status, words } = await this.judge(request, {
        ...taken,
        ...read,
        modified: localMoment(source.modified),
        path: shelf.pathOf(taken),
        preview: preview ? shelf.previewPathOf(taken.id) : null,
      })
      const entry: ShelfEntry = {
        ...taken,
        projectPath: request.projectPath,
        conversationId: request.conversationId,
        source: request.path,
        what: request.what,
        recipient: request.recipient,
        status,
        verdict: words,
        isAllowedByPerson: false,
        shownAt: now(),
      }

      await shelf.put(entry)

      return entry
    } catch (error) {
      await shelf.discard(taken.id)

      throw error
    }
  }

  async card(id: string): Promise<AttachmentCard | null> {
    const entry = this.host.shelf.find(id)

    if (!entry) return null

    const { name, bytes, what, recipient, status, verdict, isAllowedByPerson } = entry
    const preview = await this.host.shelf.cardOf(id)

    return { id, name, bytes, what, recipient, status, verdict, isAllowedByPerson, preview }
  }

  /** Человек разрешил файл сам: он его видел, поэтому решение проверяющего больше не держит. */
  async allow(id: string): Promise<AttachmentCard | null> {
    const entry = this.host.shelf.find(id)

    if (entry && entry.status !== 'ready') {
      await this.host.shelf.put({ ...entry, status: 'ready', isAllowedByPerson: true })
    }

    return this.card(id)
  }

  /** Такой же файл с теми же словами в этом проекте: и «да», и «нет» остаются в силе. */
  private known(
    { projectPath, what, recipient }: CheckRequest,
    { sha256, name }: Pick<ShelfEntry, 'sha256' | 'name'>,
  ): ShelfEntry | null {
    return (
      this.host.shelf
        .of(projectPath)
        .find(
          (entry) =>
            entry.sha256 === sha256 &&
            entry.name === name &&
            entry.status !== 'unchecked' &&
            same(entry.what, what) &&
            same(entry.recipient, recipient),
        ) ?? null
    )
  }

  /** Карточка встанет и в этом разговоре: в чужом чате человек её не видел. */
  private async shownHere(entry: ShelfEntry, conversationId: string | null): Promise<ShelfEntry> {
    if (entry.conversationId === conversationId) return entry

    const shown = { ...entry, conversationId, shownAt: this.host.now() }

    await this.host.shelf.put(shown)

    return shown
  }

  private async judge(
    { what, recipient, signal, projectPath }: CheckRequest,
    file: Omit<Parameters<typeof checkPrompt>[0], 'what' | 'recipient'> & { id: string },
  ): Promise<Verdict> {
    const choice = this.host.choice()
    const answer = await this.host.ask(choice.provider, {
      prompt: checkPrompt({ ...file, what, recipient }),
      schema: VERDICT_SCHEMA,
      model: judgingModel(choice),
      effort: 'low',
      // В папке записи - только этот файл и его картинка: читать проверяющему больше нечего.
      cwd: this.host.shelf.folderOf(file.id),
      projectPath,
      timeoutMs: CHECK_MS,
      signal,
      readProject: true,
    })

    if (signal?.aborted) throw new ArgumentError('The check was cancelled.')
    if ('error' in answer) {
      return { status: 'unchecked', words: `The checking AI did not answer: ${answer.error}` }
    }

    return (
      parseVerdict(answer.output) ?? {
        status: 'unchecked',
        words: 'The checking AI gave no clear answer.',
      }
    )
  }
}

const refusedSecret = (reason: string): ArgumentError =>
  new ArgumentError(
    `${reason} Such files are never sent by an AI, so it was not put on the shelf. Tell the user; if it has to go, they send it themselves.`,
  )
