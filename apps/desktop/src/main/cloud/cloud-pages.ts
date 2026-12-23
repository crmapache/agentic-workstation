import { FILE_PART_BYTES } from '@agentic-workstation/cloud-protocol/api'
import type {
  PublishRequest,
  PublishResponse,
  PageThreadsResponse,
} from '@agentic-workstation/cloud-protocol/pages-api'
import { pageFileId } from '@agentic-workstation/cloud-protocol/pages-api'

import type { CloudSigner } from './cloud-client'
import { jsonOf, signedFetch } from './cloud-client'
import type { PartTransport } from './cloud-parts'

/**
 * Публичные страницы артефактов в облаке (ADR 0279). Единственное, что уходит туда открыто: человек
 * сам отдал страницу по ссылке. Файлы страницы едут теми же частями, что файлы комментариев, только без
 * шифра - их увидит любой, у кого есть ссылка.
 */
export type CloudPages = {
  /** null - такой страницы у аккаунта больше нет: открывать её заново, с новым именем. */
  publish: (request: PublishRequest) => Promise<PublishResponse | null>
  remove: (key: string) => Promise<void>
  act: (key: string, act: object) => Promise<void>
  /** Ветки страниц, поменявшиеся после since. */
  threads: (since: number) => Promise<PageThreadsResponse>
  putFile: (key: string, src: string, bytes: Buffer) => Promise<void>
}

const PUBLISH_TIMEOUT_MS = 60_000
const TIMEOUT_MS = 30_000

export const httpPages = (
  baseUrl: string,
  signer: CloudSigner,
  parts: PartTransport,
): CloudPages => {
  const send = signedFetch(baseUrl, signer)
  const post = (path: string, body: object, timeoutMs = TIMEOUT_MS) =>
    send({ method: 'POST', path, body: JSON.stringify(body), timeoutMs })

  return {
    publish: async (request) => {
      const response = await post('/v1/page', request, PUBLISH_TIMEOUT_MS)

      return response.status === 404 ? null : jsonOf<PublishResponse>(response)
    },
    // Страницы уже нет - цель достигнута, а не ошибка.
    remove: async (key) => {
      await (await post('/v1/page/delete', { key })).arrayBuffer()
    },
    act: async (key, act) => {
      await jsonOf(await post('/v1/page/act', { key, act }))
    },
    threads: async (since) =>
      jsonOf<PageThreadsResponse>(
        await send({
          method: 'GET',
          path: `/v1/pages/threads?since=${since}`,
          body: '',
          timeoutMs: TIMEOUT_MS,
        }),
      ),
    putFile: async (key, src, bytes) => {
      const file = pageFileId(key, src)
      await parts.reserve(file, bytes.length)

      for (let at = 0, index = 0; at < bytes.length; at += FILE_PART_BYTES, index += 1) {
        await parts.put(`${file}.${index}`, bytes.subarray(at, at + FILE_PART_BYTES), 'artifacts')
      }
    },
  }
}
