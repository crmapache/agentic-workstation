import type { PutPartResponse, DeletePartsResponse } from '@agentic-workstation/cloud-protocol/api'
import { MAX_DELETE_PARTS } from '@agentic-workstation/cloud-protocol/api'
import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import { openBytes, sealBytes } from '@agentic-workstation/cloud-protocol/node-seal'

import { CloudFault, signedFetch } from './cloud-client'

/**
 * Части файлов в облаке (ADR 0236): файлы комментариев трекера лежат отдельно от записей, частями
 * шифром ключа аккаунта. Сервер видит только id части и её размер.
 */

/** Разговор с облаком о частях - байтами шифра; подделка в тестах - без сети. */
export type PartTransport = {
  put: (id: string, sealed: Buffer) => Promise<void>
  /** Шифр части; null - такой части в облаке нет. */
  get: (id: string) => Promise<Buffer | null>
  remove: (ids: readonly string[]) => Promise<void>
}

/**
 * Части файлов для книги: байты открытым текстом туда и обратно, шифр - здесь. Ключа книга не
 * видит, как и окно. Сбой сети и отказ облака - CloudFault, как у записей.
 */
export type CloudFiles = {
  put: (partId: string, bytes: Buffer) => Promise<void>
  /** Байты части; null - части нет (ещё не доехала) или она не открылась этим ключом. */
  get: (partId: string) => Promise<Buffer | null>
  remove: (partIds: readonly string[]) => Promise<void>
}

/** Часть файла - мегабайты: на медленной сети ей нужно дольше, чем пачке записей. */
const PART_TIMEOUT_MS = 120_000
const DELETE_TIMEOUT_MS = 30_000

export const httpParts = (baseUrl: string, account: CloudAccount): PartTransport => {
  const send = signedFetch(baseUrl, account)

  return {
    put: async (id, sealed) => {
      const response = await send({
        method: 'POST',
        path: `/v1/part?id=${encodeURIComponent(id)}`,
        body: sealed,
        contentType: 'application/octet-stream',
        timeoutMs: PART_TIMEOUT_MS,
      })

      // 404 на запись части - аккаунта на сервере ещё нет (первая запись не дошла): позже.
      if (response.status === 404) throw new CloudFault('offline')

      await response.json().catch(() => null as PutPartResponse | null)
    },
    get: async (id) => {
      const response = await send({
        method: 'GET',
        path: `/v1/part?id=${encodeURIComponent(id)}`,
        body: '',
        timeoutMs: PART_TIMEOUT_MS,
      })

      if (response.status === 404) return null

      return Buffer.from(await response.arrayBuffer())
    },
    remove: async (ids) => {
      for (let start = 0; start < ids.length; start += MAX_DELETE_PARTS) {
        const response = await send({
          method: 'POST',
          path: '/v1/parts/delete',
          body: JSON.stringify({ ids: ids.slice(start, start + MAX_DELETE_PARTS) }),
          timeoutMs: DELETE_TIMEOUT_MS,
        })

        if (response.status === 404) throw new CloudFault('server')

        await response.json().catch(() => null as DeletePartsResponse | null)
      }
    },
  }
}

/** Части файлов ключом аккаунта: id части - в доп. данных шифра. */
export const cloudFilesOf = (account: CloudAccount, transport: PartTransport): CloudFiles => ({
  put: (partId, bytes) => transport.put(partId, sealBytes(account.sealKey, partId, bytes)),
  get: async (partId) => {
    const sealed = await transport.get(partId)

    return sealed ? openBytes(account.sealKey, partId, sealed) : null
  },
  remove: (partIds) => (partIds.length > 0 ? transport.remove(partIds) : Promise.resolve()),
})
