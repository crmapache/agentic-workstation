import type { FSWatcher } from 'node:fs'
import { watch } from 'node:fs'
import { open, stat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import type { AcpFollower, AcpOwnEvent, AcpFollowFrom } from '../acp/acp-follow'
import type { AcpToolCall } from '../acp/protocol/acp-types'
import { KimiJournal } from './kimi-journal'
import { sessionDirOf } from './kimi-turn-failure'

/**
 * Запасной шаг чтения журнала: событие файловой системы приходит сразу, но может и потеряться,
 * а журнал новой сессии появляется не сразу после её создания.
 */
const POLL_MS = 1000

/**
 * Сколько ждать в журнале строки вопроса разрешения, когда вопрос ACP уже пришёл: Kimi пишет её
 * раньше, чем спрашивает, но запись на диск может отстать на миг.
 */
const APPROVAL_TRIES = 10
const APPROVAL_PAUSE_MS = 50

/** Сколько байт журнала читается за раз: строка с картинкой в сообщении бывает в мегабайты. */
const CHUNK_BYTES = 4 * 1024 * 1024

const NEWLINE = 0x0a

/** Журнал основного агента сессии; null - Kimi о сессии ещё не знает. */
export const wirePathOf = async (home: string, sessionId: string): Promise<string | null> => {
  const index = await readFile(join(home, 'session_index.jsonl'), 'utf8').catch(() => '')
  const dir = sessionDirOf(index, sessionId)

  return dir ? join(dir, 'agents', 'main', 'wire.jsonl') : null
}

/**
 * Слежение за журналом сессии Kimi (ADR 0137): дописанные строки - по событию файловой системы и
 * запасным шагом, по порядку и целыми (недописанный хвост ждёт следующего чтения). Разбор -
 * KimiJournal.
 */
class KimiFollow implements AcpFollower {
  readonly ready: Promise<void>
  private readonly journal: KimiJournal
  private path: string | null = null
  private offset = 0
  private rest = Buffer.alloc(0)
  private chain: Promise<void> = Promise.resolve()
  /** Чтение, которое встало в цепочку, но ещё не началось: новые просьбы ждут его же. */
  private queued: Promise<void> | null = null
  private watcher: FSWatcher | null = null
  private readonly timer: NodeJS.Timeout
  private stopped = false

  constructor(
    private readonly home: string,
    private readonly sessionId: string,
    from: AcpFollowFrom,
    emit: (event: AcpOwnEvent) => void,
  ) {
    this.journal = new KimiJournal((event) => {
      if (!this.stopped) emit(event)
    })
    this.ready = this.locate(from).catch((error: unknown) => {
      console.warn('[kimi] журнал сессии не найден:', this.sessionId, error)
    })
    this.timer = setInterval(() => void this.read(), POLL_MS)
    this.timer.unref()
  }

  prompting(): void {
    this.journal.prompting()
  }

  async prompted(): Promise<boolean> {
    await this.ready
    await this.read()

    return this.journal.prompted()
  }

  release(): void {
    this.journal.release()
  }

  async approval(toolCallId: string): Promise<AcpToolCall | null> {
    await this.ready

    for (let tries = 1; ; tries += 1) {
      await this.read()

      const call = this.journal.approval(toolCallId)

      if (call || tries >= APPROVAL_TRIES || this.stopped) return call

      await delay(APPROVAL_PAUSE_MS)
    }
  }

  stop(): void {
    this.stopped = true
    clearInterval(this.timer)
    this.watcher?.close()
    this.watcher = null
  }

  /**
   * Найти журнал. С конца - только то, что допишется после (историю ленты уже повторил каталог);
   * журнал, появившийся позже, - весь новый.
   */
  private async locate(from: AcpFollowFrom): Promise<void> {
    const path = await wirePathOf(this.home, this.sessionId)

    if (!path || this.stopped) return

    this.offset = from === 'end' ? ((await stat(path).catch(() => null))?.size ?? 0) : 0
    this.path = path
    this.watch(path)
  }

  private watch(path: string): void {
    try {
      this.watcher = watch(path, () => void this.read())
      // Журнал пропал или наблюдение оборвалось - остаётся запасной шаг.
      this.watcher.on('error', () => {
        this.watcher?.close()
        this.watcher = null
      })
    } catch {
      this.watcher = null
    }
  }

  /** Прочитать дописанное: по одному чтению за раз, просьба во время чтения - следующим. */
  private read(): Promise<void> {
    if (this.queued) return this.queued

    const next = this.chain
      .then(() => {
        this.queued = null

        return this.drain()
      })
      .catch((error: unknown) => {
        console.warn('[kimi] журнал сессии не прочитался:', this.sessionId, error)
      })

    this.queued = next
    this.chain = next

    return next
  }

  private async drain(): Promise<void> {
    if (this.stopped) return
    if (!this.path) {
      await this.locate('start')
      if (!this.path) return
    }

    const file = await open(this.path, 'r').catch(() => null)

    if (!file) return

    try {
      const { size } = await file.stat()

      while (this.offset < size && !this.stopped) {
        const length = Math.min(size - this.offset, CHUNK_BYTES)
        const buffer = Buffer.alloc(length)
        const { bytesRead } = await file.read(buffer, 0, length, this.offset)

        if (bytesRead === 0) break

        this.offset += bytesRead
        this.take(buffer.subarray(0, bytesRead))
      }
    } finally {
      await file.close()
    }
  }

  /** Куски байт - в целые строки: режется по байту перевода строки, до раскодирования UTF-8. */
  private take(chunk: Buffer): void {
    let data = this.rest.length > 0 ? Buffer.concat([this.rest, chunk]) : chunk
    let end = data.indexOf(NEWLINE)

    while (end !== -1) {
      const line = data.subarray(0, end).toString('utf8')

      if (line) this.journal.line(line)
      data = data.subarray(end + 1)
      end = data.indexOf(NEWLINE)
    }

    this.rest = Buffer.from(data)
  }
}

/** Слежение за ходами Kimi мимо ACP - для разговора панели (AcpAgent.follow). home - папка Kimi в IDE. */
export const kimiFollow =
  (home: string) =>
  (sessionId: string, from: AcpFollowFrom, emit: (event: AcpOwnEvent) => void): AcpFollower =>
    new KimiFollow(home, sessionId, from, emit)
