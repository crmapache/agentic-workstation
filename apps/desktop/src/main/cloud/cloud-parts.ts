import type { ReserveResponse } from '@agentic-workstation/cloud-protocol/account-api'
import type {
  PartPool,
  PutPartResponse,
  DeletePartsResponse,
} from '@agentic-workstation/cloud-protocol/api'
import {
  MAX_PART_BYTES,
  FILE_PART_BYTES,
  MAX_DELETE_PARTS,
} from '@agentic-workstation/cloud-protocol/api'
import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import { openBytes, sealBytes } from '@agentic-workstation/cloud-protocol/node-seal'

import type { CloudSigner } from './cloud-client'
import { CloudFault, signedFetch } from './cloud-client'

/**
 * Части файлов в облаке (ADR 0236): файлы комментариев трекера лежат отдельно от записей, частями
 * шифром ключа аккаунта. Сервер видит только id части и её размер.
 */

/** Разговор с облаком о частях - байтами шифра; подделка в тестах - без сети. */
export type PartTransport = {
  put: (id: string, sealed: Buffer, pool?: PartPool) => Promise<void>
  /** Шифр части; null - такой части в облаке нет. */
  get: (id: string) => Promise<Buffer | null>
  remove: (ids: readonly string[]) => Promise<void>
  /** Занять место под файл целиком (ADR 0276); сколько байт его частей уже лежит в облаке. */
  reserve: (file: string, bytes: number) => Promise<number>
}

/**
 * Части файлов для книги: байты открытым текстом туда и обратно, шифр - здесь. Ключа книга не
 * видит, как и окно. Сбой сети и отказ облака - CloudFault, как у записей.
 */
export type CloudFiles = {
  put: (partId: string, bytes: Buffer, pool?: PartPool) => Promise<void>
  /** Байты части; null - части нет (ещё не доехала) или она не открылась этим ключом. */
  get: (partId: string) => Promise<Buffer | null>
  remove: (partIds: readonly string[]) => Promise<void>
  /**
   * Занять место под файл из size байт до первой части: не влезает - отказ сразу, а не на последней
   * части. Ответ - сколько первых частей уже лежит в облаке: недогруженный файл облако через час
   * убирает, и продолжать с прежнего места тогда нельзя.
   */
  reserve: (fileId: string, size: number) => Promise<number>
}

/** Сколько байт шифр добавляет к части. */
const SEAL_BYTES = MAX_PART_BYTES - FILE_PART_BYTES

/** Часть файла - мегабайты: на медленной сети ей нужно дольше, чем пачке записей. */
const PART_TIMEOUT_MS = 120_000
const DELETE_TIMEOUT_MS = 30_000

export const httpParts = (baseUrl: string, signer: CloudSigner): PartTransport => {
  const send = signedFetch(baseUrl, signer)

  return {
    put: async (id, sealed, pool = 'files') => {
      const response = await send({
        method: 'POST',
        path: `/v1/part?id=${encodeURIComponent(id)}${pool === 'files' ? '' : `&pool=${pool}`}`,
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
    reserve: async (file, bytes) => {
      const response = await send({
        method: 'POST',
        path: '/v1/reserve',
        body: JSON.stringify({ file, bytes }),
        timeoutMs: DELETE_TIMEOUT_MS,
      })
      const reply = (await response.json().catch(() => null)) as Partial<ReserveResponse> | null

      // Прежний сервер места заранее не занимает (404): части уходят как раньше, с начала.
      return response.ok && typeof reply?.held === 'number' ? reply.held : 0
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
  put: (partId, bytes, pool) =>
    transport.put(partId, sealBytes(account.sealKey, partId, bytes), pool),
  reserve: async (fileId, size) => {
    const parts = Math.max(1, Math.ceil(size / FILE_PART_BYTES))
    const held = await transport.reserve(fileId, size + parts * SEAL_BYTES)

    return Math.min(parts, Math.floor(held / MAX_PART_BYTES))
  },
  get: async (partId) => {
    const sealed = await transport.get(partId)

    return sealed ? openBytes(account.sealKey, partId, sealed) : null
  },
  remove: (partIds) => (partIds.length > 0 ? transport.remove(partIds) : Promise.resolve()),
})
