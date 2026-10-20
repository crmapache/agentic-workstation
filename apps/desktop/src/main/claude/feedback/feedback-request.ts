import type { FeedbackKind, FeedbackFailure } from '@shared/claude-feedback'

import type { OutgoingFile } from './feedback-attachments'
import {
  FEEDBACK_PATH,
  FEEDBACK_KEY_ENV,
  FEEDBACK_URL_ENV,
  FILENAME_MAX_CHARS,
  FEEDBACK_KEY_HEADER,
  FEEDBACK_SERVICE_KEY,
  FEEDBACK_SERVICE_URL,
} from './feedback.constants'

/** Что уходит сервису - те же поля, что шлёт ACC (feedback-service/README.md). */
export type FeedbackForm = {
  kind: FeedbackKind
  text: string
  email: string
  /** Версии одной строкой: сервис ставит её в начало сообщения, не разбирая отчёт. */
  environment: string
  /** Отладочный отчёт; null - человек его не приложил. */
  report: string | null
  files: readonly OutgoingFile[]
}

/** Куда и с каким ключом. */
export type FeedbackTarget = { url: string; key: string }

/** Готовый запрос: тело уже собрано в multipart, заголовок с его границей - рядом. */
export type FeedbackHttpRequest = { url: string; headers: Record<string, string>; body: Uint8Array }

/** Адрес и ключ: опубликованные или подменённые окружением для проверки на своей машине. */
export const feedbackTarget = (
  env: Readonly<Record<string, string | undefined>>,
): FeedbackTarget => {
  const url = env[FEEDBACK_URL_ENV]?.trim() || FEEDBACK_SERVICE_URL

  return {
    url: `${url.replace(/\/+$/, '')}${FEEDBACK_PATH}`,
    key: env[FEEDBACK_KEY_ENV]?.trim() || FEEDBACK_SERVICE_KEY,
  }
}

/**
 * Имя файла, которое не выберется из поля формы: кавычки и переводы строк в имени - способ
 * протащить в multipart заголовки на свой выбор, а назвать файл человек может как угодно.
 * Не ASCII остаётся как есть: сервис читает заголовки частей в UTF-8, и «снимок.png» не
 * должен прийти рядом вопросительных знаков.
 */
export const safeFilename = (name: string): string =>
  name.replace(/[\r\n"\\]/g, '_').slice(-FILENAME_MAX_CHARS) || 'file'

/**
 * Запрос целиком. Текстовые части первыми: кто читает запрос (или его журнал по пути),
 * видит, о чём он, раньше, чем пролистает мегабайты вложений. Тело собирается здесь, а не
 * в fetch: так его можно проверить тестом, разобрав обратно, и отдать сетевому стеку
 * Chromium (net.fetch) готовыми байтами.
 */
export const buildFeedbackRequest = async (
  form: FeedbackForm,
  target: FeedbackTarget,
): Promise<FeedbackHttpRequest> => {
  const data = new FormData()

  data.append('kind', form.kind)
  data.append('text', form.text)
  data.append('email', form.email)
  data.append('environment', form.environment)

  if (form.report !== null) {
    data.append(
      'report',
      new Blob([form.report], { type: 'text/plain; charset=utf-8' }),
      'report.txt',
    )
  }

  for (const file of form.files) {
    const blob = new Blob([new Uint8Array(file.bytes)], { type: 'application/octet-stream' })

    data.append('file', blob, safeFilename(file.name))
  }

  const encoded = new Response(data)

  return {
    url: target.url,
    headers: {
      'content-type': encoded.headers.get('content-type') ?? 'multipart/form-data',
      // Общий ключ - замедлитель против сканеров, а не вход (feedback.constants.ts).
      [FEEDBACK_KEY_HEADER]: target.key,
    },
    body: new Uint8Array(await encoded.arrayBuffer()),
  }
}

/**
 * Ответ сервиса - кодом причины для окна; null - дошло. 502 и прочее - «сервис не смог»:
 * сервис сам не считает такую попытку в часовую долю, так что повтор честен.
 */
export const failureOf = (status: number): FeedbackFailure | null => {
  if (status >= 200 && status < 300) return null
  if (status === 413) return 'tooLarge'
  if (status === 429) return 'tooMany'
  if (status === 400 || status === 403) return 'refused'

  return 'service'
}

/**
 * Строка для журнала из ошибки, которой часто нечего сказать: имя, которое не
 * разрешилось, приходит цепочкой причин без сообщений. Идём по цепочке - имена и первое,
 * что хоть кто-то сказал. Без стека.
 */
export const describeFailure = (failure: unknown): string => {
  const chain: Error[] = []
  let current: unknown = failure

  while (current instanceof Error && chain.length < 6 && !chain.includes(current)) {
    chain.push(current)
    current = current.cause
  }

  if (chain.length === 0) return String(failure)

  const said = chain.map((error) => error.message.trim()).find(Boolean)
  const names = chain.map((error) => error.name).join(' <- ')

  return said ? `${names}: ${said}` : names
}
