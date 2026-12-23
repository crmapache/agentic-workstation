import type { PullResponse, PushResponse } from '@agentic-workstation/cloud-protocol/api'
import { MAX_WAIT_SECONDS, pushRequestSchema } from '@agentic-workstation/cloud-protocol/api'

import type { Accounts } from './accounts.ts'
import type { Signer } from './auth.ts'
import type { Pages } from './pages.ts'
import type { Pairings } from './pairings.ts'
import { intParam } from './query.ts'
import type { Take } from './rate-limit.ts'
import type { Records } from './records.ts'
import { ok, failure, Refusal, limitRefusal } from './replies.ts'
import type { Handler, CloudHead } from './request.ts'
import { bodyOf } from './request.ts'
import type { Waiters } from './waiters.ts'

export type RecordRouteDeps = {
  records: Records
  accounts: Accounts
  pairings: Pairings
  pages: Pages
  waiters: Waiters
  /** Можно ли с этого адреса завести ещё один аккаунт. */
  newAccount: (caller: string) => Take
  log: (line: string) => void
}

/** Маршруты записей: принять пачку и отдать новое, с долгим ожиданием перемен (ADR 0102). */
export const createRecordRoutes = (deps: RecordRouteDeps) => {
  const push: Handler = (head, body, signer) => {
    const { records } = bodyOf(pushRequestSchema, body)

    try {
      const { response, created } = deps.records.push(signer.key, records, () => {
        const take = deps.newAccount(head.caller)

        if (take !== 'ok')
          throw limitRefusal(take, 'Too many new accounts from this address, try later.')
      })

      if (created) deps.log(`новый аккаунт ${signer.id}`)
      if (response.results.some((result) => result.ok)) deps.waiters.wake(signer.key)

      return ok<PushResponse>(response)
    } catch (error) {
      if (error instanceof Refusal && error.code === 'account-full')
        deps.log(`аккаунт ${signer.id} полон: ${error.message}`)

      throw error
    }
  }

  /**
   * Просьба нового компьютера едет вместе с забором (ADR 0276): отдельного канала к IDE у облака
   * нет. IDE называет, что уже видела (`pairing=<id>.<версия>`); новое отвечает сразу, а не через
   * срок ожидания. Прежняя IDE параметра не шлёт и о просьбах не узнаёт.
   */
  const pairingOf = (head: CloudHead, signer: Signer) => {
    const seen = head.query.get('pairing')

    if (seen === null || !deps.accounts.isMember(signer.key, signer.device)) return null

    const held = deps.pairings.requestOf(signer.key)
    const stamp = held ? `${held.request.id}.${held.version}` : ''

    return { pairing: held?.request ?? null, isNews: stamp !== seen, stamp }
  }

  /**
   * Комментарии к публичным страницам (ADR 0279) - тем же путём: IDE называет счётчик, который видела
   * (`pages=<число>`), и вырос он - забор отвечает сразу. Сами ветки она спрашивает отдельно.
   */
  const pagesOf = (head: CloudHead, signer: Signer) => {
    const seen = head.query.get('pages')
    if (seen === null) return null
    const revision = deps.pages.accountRevision(signer.key)

    return { revision, isNews: String(revision) !== seen }
  }

  const pull: Handler = async (head, _body, signer) => {
    const since = intParam(head.query, 'since', Number.MAX_SAFE_INTEGER, 0)
    const wait = intParam(head.query, 'wait', MAX_WAIT_SECONDS, 0)

    if (since === null || wait === null) {
      return failure(
        'bad-request',
        `since is a whole number from 0, wait - a whole number of seconds from 0 to ${MAX_WAIT_SECONDS}.`,
      )
    }

    const page = (): PullResponse => {
      const news = pairingOf(head, signer)
      const pages = pagesOf(head, signer)

      return {
        ...deps.records.pull(signer.key, since),
        ...(news && { pairing: news.pairing, pairingStamp: news.stamp }),
        ...(pages && { pagesRevision: pages.revision }),
      }
    }
    const first = page()

    // IDE впереди сервера (база поднята из бэкапа) - ждать нечего: пусть сразу увидит меньшую
    // версию и заберёт всё заново.
    if (
      first.records.length > 0 ||
      wait === 0 ||
      since > first.rev ||
      pairingOf(head, signer)?.isNews === true ||
      pagesOf(head, signer)?.isNews === true
    )
      return ok(first)

    const woken = deps.waiters.wait(signer.key, head.caller, wait * 1000, head.signal)

    // Мест ждать нет - отвечаем пустой страницей сразу, IDE спросит снова.
    if (!woken) return ok(first)

    await woken

    if (head.signal.aborted) return null

    // Разбудить могли и потому, что этот компьютер убрали или аккаунт удалили.
    deps.accounts.admit(signer)

    return ok(page())
  }

  return { push, pull }
}
