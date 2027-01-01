import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gunzipSync, zstdDecompressSync } from 'node:zlib'

/** Запрос к модели: сколько их было, столько раз CLI говорил с ней. */
export type ModelRequest = { url: string; auth: string; body: string }

export type MockModel = {
  url: string
  requests: ModelRequest[]
  /** Следующий ход Codex получит 401: процесс попросит свежий токен. */
  rejectOnce: () => void
  close: () => Promise<void>
}

const bodyOf = (chunks: Buffer[], encoding: string | undefined): string => {
  const bytes = Buffer.concat(chunks)

  if (encoding === 'zstd') return zstdDecompressSync(bytes).toString('utf8')

  return (encoding === 'gzip' ? gunzipSync(bytes) : bytes).toString('utf8')
}

const event = (type: string, data: object) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`

/** Ответ «OK» словами Anthropic Messages. */
const ANTHROPIC_OK = [
  event('message_start', {
    message: {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-haiku-5-5',
      content: [],
      stop_reason: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    },
  }),
  event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }),
  event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'OK' } }),
  event('content_block_stop', { index: 0 }),
  event('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }),
  event('message_stop', {}),
].join('')

/** Он же словами OpenAI Responses. */
const OPENAI_OK = [
  event('response.created', { response: { id: 'r1' } }),
  event('response.output_item.done', {
    output_index: 0,
    item: {
      type: 'message',
      role: 'assistant',
      id: 'm1',
      content: [{ type: 'output_text', text: 'OK' }],
    },
  }),
  event('response.completed', {
    response: { id: 'r1', usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } },
  }),
].join('')

/**
 * Модель-заглушка для настоящих Claude Code и Codex: отвечает «OK» и помнит, что ей прислали. Так
 * видно ровно то, что ушло бы модели, - без аккаунта, сети и токенов.
 */
export const startMockModel = async (): Promise<MockModel> => {
  const requests: ModelRequest[] = []
  let isRejecting = false
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []

    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      const url = request.url ?? ''
      const isClaude = url.includes('/messages') && !url.includes('count_tokens')
      const isCodex = url.includes('/responses') && request.method === 'POST'

      if (isClaude || isCodex) {
        requests.push({
          url,
          auth: request.headers.authorization ?? '',
          body: bodyOf(chunks, request.headers['content-encoding']),
        })
      }

      if (isCodex && isRejecting) {
        isRejecting = false
        response.writeHead(401, { 'content-type': 'application/json' }).end('{"error":{}}')
      } else if (isClaude || isCodex) {
        response.writeHead(200, { 'content-type': 'text/event-stream' })
        response.end(isClaude ? ANTHROPIC_OK : OPENAI_OK)
      } else {
        response.writeHead(404, { 'content-type': 'application/json' }).end('{}')
      }
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    rejectOnce: () => {
      isRejecting = true
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

/** Метки, дошедшие до модели в этих запросах, - без повторов и по алфавиту. */
export const marksIn = (requests: readonly ModelRequest[]): string[] =>
  [
    ...new Set(
      requests.flatMap(({ body }) => body.match(/mark-(user|above|project)-[a-z]+/g) ?? []),
    ),
  ].sort()
