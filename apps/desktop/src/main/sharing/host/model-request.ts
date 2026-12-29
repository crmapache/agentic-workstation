import { isRecord } from '@shared/records'

/**
 * Поля запроса к модели, которые гость может задать. Прочее у провайдеров бывает платным или уводит
 * мимо того, чем делились: запасные модели, поисковые дополнения, выбор поставщика.
 */
const FIELDS: readonly string[] = [
  'model',
  'messages',
  'stream',
  'temperature',
  'top_p',
  'top_k',
  'min_p',
  'max_tokens',
  'max_completion_tokens',
  'stop',
  'seed',
  'tools',
  'tool_choice',
  'parallel_tool_calls',
  'response_format',
  'reasoning',
  'reasoning_effort',
  'include_reasoning',
  'frequency_penalty',
  'presence_penalty',
  'repetition_penalty',
]

/** Картинка по адресу скачивалась бы из сети хозяина, в том числе домашней. */
const isOutside = (part: unknown): boolean => {
  if (!isRecord(part)) return false

  const image = isRecord(part['image_url']) ? part['image_url']['url'] : part['image_url']

  return image !== undefined && !(typeof image === 'string' && image.startsWith('data:'))
}

const isTooFar = (messages: unknown): boolean =>
  Array.isArray(messages) &&
  messages.some(
    (message) =>
      isRecord(message) && Array.isArray(message['content']) && message['content'].some(isOutside),
  )

/** Запрос гостя - только своими полями и к своей модели; нельзя - null. */
export const allowedRequest = (
  bytes: Buffer,
  isShared: (model: unknown) => boolean,
): Record<string, unknown> | null => {
  try {
    const body: unknown = JSON.parse(bytes.toString('utf8'))

    if (!isRecord(body) || !isShared(body['model']) || isTooFar(body['messages'])) return null

    return Object.fromEntries(Object.entries(body).filter(([name]) => FIELDS.includes(name)))
  } catch {
    return null
  }
}
