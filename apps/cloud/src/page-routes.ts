import type {
  PublishResponse,
  PageThreadsResponse,
} from '@agentic-workstation/cloud-protocol/pages-api'
import {
  pageActSchema,
  pageKeySchema,
  publishSchema,
  MAX_PAGE_BYTES,
} from '@agentic-workstation/cloud-protocol/pages-api'
import { commentAct } from '@agentic-workstation/artifact-kit/comments/act'

import type { Accounts } from './accounts.ts'
import type { Pages } from './pages.ts'
import { intParam } from './query.ts'
import { ok, failure, Refusal } from './replies.ts'
import type { Handler } from './request.ts'
import { bodyOf } from './request.ts'
import type { Waiters } from './waiters.ts'

/** Содержание страницы и поля вокруг него. */
export const PUBLISH_BODY_BYTES = MAX_PAGE_BYTES + 64 * 1024
export const ACT_BODY_BYTES = 16 * 1024

export type PageRouteDeps = { pages: Pages; accounts: Accounts; waiters: Waiters }

/**
 * Страницы глазами автора (ADR 0279): открыть и обновить, закрыть, прочитать и вести комментарии.
 * Подписано ключом аккаунта, как всё остальное; публиковать может только аккаунт с почтой - иначе
 * чужую свалку на нашем домене не с кого спросить.
 */
export const createPageRoutes = ({ pages, accounts, waiters }: PageRouteDeps) => {
  const publish: Handler = (_head, body, signer) => {
    const request = bodyOf(publishSchema, body)
    if (!accounts.hasEmail(signer.key))
      throw new Refusal('signed-out', 'Sign in by email to open a page to others.')

    return ok<PublishResponse>(pages.publish(signer.key, request))
  }

  const remove: Handler = (_head, body, signer) => {
    pages.remove(signer.key, bodyOf(pageKeySchema, body).key)

    return ok({ ok: true })
  }

  const act: Handler = (_head, body, signer) => {
    const { key, act: value } = bodyOf(pageActSchema, body)
    const parsed = commentAct.safeParse(value)
    if (!parsed.success) return failure('bad-request', 'act: not a comment action.')
    pages.actAsOwner(signer.key, key, parsed.data)
    // Другой компьютер автора видит то же самое.
    waiters.wake(signer.key)

    return ok({ ok: true })
  }

  const threads: Handler = (head, _body, signer) => {
    const since = intParam(head.query, 'since', Number.MAX_SAFE_INTEGER, 0)
    if (since === null) return failure('bad-request', 'since is a whole number from 0.')

    return ok<PageThreadsResponse>(pages.changedSince(signer.key, since))
  }

  return { publish, remove, act, threads }
}
