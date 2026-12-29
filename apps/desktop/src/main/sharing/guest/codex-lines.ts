import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { isRecord } from '@shared/records'

import { THREAD_ID, findJournal, CODEX_JOURNAL, isJournalName } from '../codex-journals'
import type { LineEvents, LineTransport } from '../../process/line-transport'
import type { Environment } from '../../process/shell-env'
import type { JournalBook } from './journal-book'
import type { OpenAgent } from './journal-courier'
import { bringJournal } from './journal-courier'
import { JournalKeeper } from './journal-keeper'

export type CodexJournalInput = {
  openAgent: OpenAgent
  book: JournalBook
  key: string
  projectPath: string
  /** Окружение местного Codex: чья папка, там и журналы. */
  env: Environment
  /** Поток, который продолжается или ветвится; новый разговор - null. */
  threadId: string | null
}

/** Журналы Codex разговора на чужом аккаунте: отвезти хозяину и складывать его строки к себе. */
export class CodexJournals {
  private readonly keeper: JournalKeeper
  private readonly files = new Map<string, string>()
  readonly home: string

  constructor(private readonly input: CodexJournalInput) {
    this.keeper = new JournalKeeper(input.book, input.key)
    this.home = input.env['CODEX_HOME'] || join(homedir(), '.codex')
  }

  /** Хозяин знает поток целиком; ответ - откуда ждать новых строк. null - разговор новый. */
  async bring(): Promise<{ threadId: string; from: number } | null> {
    const { threadId, openAgent, book, key, projectPath } = this.input
    const name = threadId ? await findJournal(this.home, threadId) : null

    if (!threadId || !name) return null

    const file = join(this.home, name)

    this.files.set(threadId, file)

    const from = await bringJournal({
      openAgent,
      book,
      key,
      session: threadId,
      file,
      request: { threadId, name, guestDir: projectPath },
    })

    return { threadId, from }
  }

  /** Кусок журнала от хозяина: свой поток или новый; чужой файл этого компьютера он не допишет. */
  keep(params: unknown): void {
    const { threadId, name, to, text } = isRecord(params) ? params : {}

    if (typeof threadId !== 'string' || !THREAD_ID.test(threadId) || typeof text !== 'string')
      return

    const file = this.files.get(threadId) ?? this.fresh(threadId, name)

    if (!file) return

    this.keeper.keep({ session: threadId, file, text, host: typeof to === 'number' ? to : 0 })
  }

  done(): Promise<void> {
    return this.keeper.done()
  }

  private fresh(threadId: string, name: unknown): string | null {
    const file = isJournalName(name, threadId) ? join(this.home, name) : null

    if (!file || existsSync(file)) return null

    this.files.set(threadId, file)

    return file
  }
}

/** Поток `codex app-server` от хозяина: куски журнала - в свои файлы, остальное - драйверу. */
export class CodexLines implements LineTransport {
  constructor(
    private readonly inner: LineTransport,
    private readonly journals: CodexJournals,
  ) {}

  listen(events: LineEvents): void {
    this.inner.listen({
      onLine: (line) => {
        if (!line.includes(`"${CODEX_JOURNAL}"`)) return events.onLine(line)

        const message = parse(line)

        if (message?.['method'] === CODEX_JOURNAL) this.journals.keep(message['params'])
        else events.onLine(line)
      },
      // Последние строки журнала ещё ложатся: следующий процесс читал бы файл без них.
      onExit: (code, stderrTail) => {
        void this.journals.done().then(() => events.onExit(code, stderrTail))
      },
    })
  }

  get isAlive(): boolean {
    return this.inner.isAlive
  }

  get isStopping(): boolean {
    return this.inner.isStopping
  }

  get stderr(): string {
    return this.inner.stderr
  }

  write(text: string): void {
    this.inner.write(text)
  }

  async stop(): Promise<void> {
    await this.inner.stop()
    await this.journals.done()
  }

  kill(): void {
    this.inner.kill()
  }
}

const parse = (line: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(line)

    return isRecord(value) ? value : null
  } catch {
    return null
  }
}
