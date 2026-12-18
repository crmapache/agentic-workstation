import { PART_ID, deletePartsSchema } from '@agentic-workstation/cloud-protocol/api'

import type { Parts } from './parts.ts'
import type { CloudResponse } from './replies.ts'
import { ok, octets, failure, Refusal } from './replies.ts'
import type { Handler, CloudHead } from './request.ts'
import { bodyOf } from './request.ts'

/**
 * Потолок тела удаления частей: 500 id до 70 знаков в JSON - около 37 КиБ. Больше исправная IDE
 * не пришлёт, и место в памяти под тело без длины занимается по этому числу, а не по 4 МиБ.
 */
export const DELETE_BODY_BYTES = 64 * 1024

const BAD_ID = 'id is a part id: <file id>.<part number>.'

/** id части из запроса (?id=); не по форме - null: чужая строка не станет путём на диске. */
const partIdOf = (head: CloudHead): string | null => {
  const id = head.query.get('id')

  return id !== null && PART_ID.test(id) ? id : null
}

export type PartRouteDeps = {
  parts: Parts
  log: (line: string) => void
}

/**
 * Маршруты частей файлов (ADR 0236): положить часть, отдать её байты, удалить части. Аккаунт -
 * всегда подписавший запрос, поэтому чужую часть не адресовать: тот же id у другого аккаунта -
 * другая часть, и для этого её просто нет.
 */
export const createPartRoutes = (deps: PartRouteDeps) => {
  /** До чтения тела: id в адресе по форме - иначе 400, а мегабайты части не читаются вовсе. */
  const checkId = (head: CloudHead): CloudResponse | null =>
    partIdOf(head) === null ? failure('bad-request', BAD_ID) : null

  const put: Handler = (head, body, signer) => {
    const id = partIdOf(head)

    if (id === null) return failure('bad-request', BAD_ID)
    if (body.length === 0) return failure('bad-request', 'A part carries at least one byte.')

    try {
      return ok(deps.parts.put(signer.key, id, body))
    } catch (error) {
      if (error instanceof Refusal && error.code === 'account-full')
        deps.log(`аккаунт ${signer.id} полон частями: ${error.message}`)

      throw error
    }
  }

  const get: Handler = (head, _body, signer) => {
    const id = partIdOf(head)

    if (id === null) return failure('bad-request', BAD_ID)

    const bytes = deps.parts.get(signer.key, id)

    return bytes ? octets(bytes) : failure('not-found', 'No such part.')
  }

  const remove: Handler = (_head, body, signer) => {
    const { ids } = bodyOf(deletePartsSchema, body)

    return ok({ deleted: deps.parts.remove(signer.key, ids) })
  }

  return { checkId, put, get, remove }
}
