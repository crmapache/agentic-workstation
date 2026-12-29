import type { ConnectionModel } from '@shared/open-models'

import type { HostAgentStart } from '../host-desk'
import { HostRefusal } from './host-refusal'
import { ModelMeter } from './model-meter'
import { allowedRequest } from './model-request'

/** Подключение моделей, которым делятся: адрес в формате OpenAI и ключ (пусто - без ключа). */
export type SharedConnection = { baseUrl: string; key: string; models: readonly ConnectionModel[] }

export type ModelsHostPlace = {
  connection: (connectionId: string) => SharedConnection | null
  fetcher?: typeof fetch
}

/** Тело запроса к модели: разговор с картинками - десятки мегабайт, но не больше. */
const BODY_MAX_BYTES = 64 * 1024 * 1024

/**
 * Запрос гостя к модели. Модель - только из этого подключения: по тому же ключу у провайдера бывают
 * и другие, а делились не ими. Расход просим всегда, иначе потолок ключа нечем считать.
 */
const checkedBody = (bytes: Buffer, connection: SharedConnection): string | null => {
  const body = allowedRequest(bytes, (id) => connection.models.some((model) => model.id === id))

  return (
    body &&
    JSON.stringify({
      ...body,
      ...(body['stream'] === true && { stream_options: { include_usage: true } }),
    })
  )
}

/** Первая строка ответа гостю: код и вид тела; дальше - тело как есть. */
const head = (status: number, contentType: string): Buffer =>
  Buffer.from(`${JSON.stringify({ status, contentType })}\n`, 'utf8')

const answerCompletion = async (
  { channel, spend, refusal }: HostAgentStart,
  connection: SharedConnection,
  bytes: Buffer,
  fetcher: typeof fetch,
): Promise<void> => {
  const refuse = (status: number, message: string) => {
    channel.write(head(status, 'application/json'))
    channel.write(Buffer.from(JSON.stringify({ error: { message } }), 'utf8'))
    channel.close({ reason: '', code: status })
  }
  const refused = refusal()
  const body = checkedBody(bytes, connection)

  if (refused !== null) return refuse(429, refused)
  if (body === null) return refuse(400, 'This model is not shared with you.')

  // Картинка в просьбе - мегабайт знаков, а токенов в ней немного: в оценку она не идёт.
  const meter = new ModelMeter(body.replace(/"data:[^"]{200,}"/g, '').length, spend)
  const abort = new AbortController()

  // Гость остановил ход или ушёл - модель не дописывает ответ впустую.
  channel.whenClosed(() => abort.abort())

  // Оборвался и ответ, и запрос: модель уже читала и писала, и это тоже расход.
  channel.whenClosed(() => meter.settle(true))

  const response = await fetcher(`${connection.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(connection.key && { authorization: `Bearer ${connection.key}` }),
    },
    body,
    signal: abort.signal,
  }).catch((error: unknown) => {
    // Сервер не взял запрос вовсе (выключен): модель не работала, и считать нечего.
    if (!abort.signal.aborted) meter.settle(false)
    throw error
  })

  channel.write(head(response.status, response.headers.get('content-type') ?? 'application/json'))

  if (response.body) {
    const reader = (response.body as ReadableStream<Uint8Array>).getReader()

    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      channel.write(part.value)
      meter.take(part.value)
    }
  }

  meter.settle(response.ok)
  channel.close({ reason: '', code: response.status })
}

/**
 * Модели хозяина для гостя (ADR 0309): у открытых моделей делятся не агентом, а подключением -
 * местной Ollama или ключом OpenRouter. Агент целиком у гостя, сюда идут только запросы к модели;
 * адрес сервера и ключ гость не узнаёт.
 */
export const startModelsAgent = (place: ModelsHostPlace, start: HostAgentStart): void => {
  const { channel, request, key } = start
  const connection = place.connection(key.accountId)

  if (!connection) {
    throw new HostRefusal('These models are not available on the other computer right now.')
  }

  if (request['ask'] === 'models') {
    channel.write(Buffer.from(JSON.stringify(connection.models), 'utf8'))

    return channel.close({ reason: '', code: 200 })
  }

  if (request['ask'] !== 'completion') throw new HostRefusal('Not allowed on a shared account.')

  const parts: Buffer[] = []
  let size = 0

  channel.listen({
    onData: (bytes) => {
      size += bytes.length
      if (size > BODY_MAX_BYTES) channel.close({ reason: 'too-big', code: 413 })
      else parts.push(Buffer.from(bytes))
    },
    onEnd: () => {
      answerCompletion(start, connection, Buffer.concat(parts), place.fetcher ?? fetch).catch(
        (error: unknown) => {
          // Причина - без адреса сервера хозяина: он бывает и в домашней сети.
          console.warn('[sharing] модель не ответила гостю', error)
          channel.close({ reason: 'The model did not answer.', code: null })
        },
      )
    },
    onClose: () => undefined,
  })
}
