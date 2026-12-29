import type { ConnectionModel, ConnectionState, ModelConnection } from '@shared/open-models'
import { isRecord } from '@shared/records'
import type { JoinedKey, JoinedState } from '@shared/sharing'

import { wordsOf } from './channel-lines'
import type { SharedAccountsSource } from './shared-accounts'

/** Подключение по чужому ключу в списке подключений: id - не из реестра своих. */
const PREFIX = 'shared-'

const STATES: Record<JoinedState, ConnectionState> = {
  calling: 'checking',
  online: 'ok',
  away: 'offline',
  paused: 'offline',
  spent: 'ok',
  revoked: 'unauthorized',
  expired: 'unauthorized',
  taken: 'unauthorized',
  version: 'failed',
}

const isModel = (value: unknown): value is ConnectionModel =>
  isRecord(value) && typeof value['id'] === 'string' && typeof value['name'] === 'string'

const RETRY_MS = 5_000

const RETRY_MAX_MS = 5 * 60_000

const LIST_MAX_BYTES = 4 * 1024 * 1024

/** Отказ до ответа модели - кодом, который OpenCode понимает: сбой связи он пробовал бы заново. */
const REFUSED: Readonly<Record<string, number>> = {
  spent: 429,
  paused: 403,
  revoked: 401,
  expired: 401,
}

const refusal = (reason: string, status: number): Response =>
  new Response(JSON.stringify({ error: { message: wordsOf(reason) } }), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/** Запрос к модели, который прокси IDE отдаёт наружу. */
export type ModelRequest = { path: string; body: Buffer; signal: AbortSignal }

/**
 * Модели других людей по их ключам (ADR 0309): стоят в меню рядом со своими подключениями. Запрос
 * едет каналом к хозяину, и ни его ключа, ни адреса сервера здесь нет.
 */
export class SharedModels {
  private source: SharedAccountsSource | null = null
  private readonly models = new Map<string, ConnectionModel[]>()
  private readonly learning = new Set<string>()
  private readonly states = new Map<string, JoinedState>()
  private readonly failures = new Map<string, number>()
  private seen = ''

  constructor(private readonly changedList: () => void) {}

  attach(source: SharedAccountsSource): void {
    this.source = source
  }

  get list(): ModelConnection[] {
    return this.keys.map(({ id, hostLabel, state }) => {
      const models = this.models.get(id)

      return {
        id: `${PREFIX}${id}`,
        kind: 'custom',
        label: hostLabel || 'Shared models',
        baseUrl: '',
        hasKey: true,
        detected: true,
        // На связи, а моделей ещё не назвал - подключение проверяется.
        state: state === 'online' && !models ? 'checking' : STATES[state],
        error: '',
        models: models ?? [],
        credits: null,
        shared: true,
      }
    })
  }

  has(connectionId: string): boolean {
    return this.keys.some((key) => `${PREFIX}${key.id}` === connectionId)
  }

  /** Ключи поменялись или хозяин вышел на связь: спросить у него модели, меню - заново. */
  changed(): void {
    for (const { id, state } of this.keys) {
      const was = this.states.get(id)

      this.states.set(id, state)
      // Пропадал - модели у него могли поменяться; отвечал отказом - следующая попытка по таймеру.
      if (state === 'online' && was !== 'online') void this.learn(id)
    }

    const view = JSON.stringify(this.list)

    if (view === this.seen) return

    this.seen = view
    this.changedList()
  }

  /** Человек просит проверить подключения: модели хозяев - тоже. */
  async refresh(): Promise<void> {
    await Promise.all(
      this.keys.filter(({ state }) => state === 'online').map(({ id }) => this.learn(id)),
    )
  }

  /** Запрос к модели - хозяину; ответ - потоком, как от обычного сервера. */
  send(connectionId: string, { path, body, signal }: ModelRequest): Promise<Response> {
    const channel =
      path === 'chat/completions'
        ? this.source?.openAgent(connectionId.slice(PREFIX.length), { ask: 'completion' }, {})
        : null

    if (!channel)
      return Promise.reject(new Error('The computer that shares these models is not online.'))

    return new Promise((resolve, reject) => {
      let before = Buffer.alloc(0)
      let controller: ReadableStreamDefaultController<Uint8Array> | null = null
      const stop = () => channel.close()

      signal.addEventListener('abort', stop, { once: true })
      channel.listen({
        onData: (bytes) => {
          if (controller) return controller.enqueue(new Uint8Array(bytes))

          before = Buffer.concat([before, bytes])

          const end = before.indexOf(10)

          if (end < 0) return

          const head: unknown = JSON.parse(before.subarray(0, end).toString('utf8'))
          const { status, contentType } = isRecord(head) ? head : {}
          const rest = before.subarray(end + 1)
          const stream = new ReadableStream<Uint8Array>({
            start: (opened) => {
              controller = opened
              if (rest.length > 0) opened.enqueue(new Uint8Array(rest))
            },
            cancel: stop,
          })

          resolve(
            new Response(stream, {
              status: typeof status === 'number' ? status : 502,
              headers: {
                'content-type': typeof contentType === 'string' ? contentType : 'application/json',
              },
            }),
          )
        },
        onClose: ({ code, reason }) => {
          signal.removeEventListener('abort', stop)

          if (!controller && REFUSED[reason]) resolve(refusal(reason, REFUSED[reason]))
          else if (!controller)
            reject(new Error(wordsOf(reason) || 'The shared models did not answer.'))
          else if (code === null)
            controller.error(new Error(wordsOf(reason) || 'The connection was closed.'))
          else controller.close()
        },
      })
      channel.write(body)
      channel.end()
    })
  }

  private async learn(keyId: string): Promise<void> {
    if (this.learning.has(keyId)) return

    this.learning.add(keyId)

    try {
      const models = await this.askModels(keyId)

      this.models.set(keyId, models)
      this.failures.delete(keyId)
      this.changed()
    } catch (error) {
      console.warn('[sharing] модели хозяина не прочитались', error)
      this.tryLater(keyId)
    } finally {
      this.learning.delete(keyId)
    }
  }

  /** Сервер моделей у хозяина ещё поднимается или выключен: спросить снова, каждый раз позже. */
  private tryLater(keyId: string) {
    const failures = (this.failures.get(keyId) ?? 0) + 1

    this.failures.set(keyId, failures)

    const timer = setTimeout(
      () => {
        if (this.keys.some(({ id, state }) => id === keyId && state === 'online')) {
          void this.learn(keyId)
        }
      },
      Math.min(RETRY_MS * 2 ** (failures - 1), RETRY_MAX_MS),
    )

    timer.unref()
  }

  private askModels(keyId: string): Promise<ConnectionModel[]> {
    return new Promise((resolve, reject) => {
      const channel = this.source?.openAgent(keyId, { ask: 'models' }, {})
      const parts: Buffer[] = []
      let size = 0

      if (!channel) return reject(new Error('the host is away'))

      channel.listen({
        onData: (bytes) => {
          size += bytes.length
          if (size > LIST_MAX_BYTES) channel.close({ reason: 'too-big', code: null })
          else parts.push(Buffer.from(bytes))
        },
        onClose: ({ code, reason }) => {
          if (code !== 200) return reject(new Error(reason))

          const models: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'))

          resolve(Array.isArray(models) ? models.filter(isModel) : [])
        },
      })
    })
  }

  private get keys(): JoinedKey[] {
    return (this.source?.joined() ?? []).filter((key) => key.provider === 'opencode')
  }
}
