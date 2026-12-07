import { useRef, useEffect, useLayoutEffect } from 'react'

import type { Conversation } from '@shared/conversation'
import type { FeedItem } from '@shared/conversation-feed'

import { useComposerStore } from './composer.store'
import { withContinueChip, holdsContinueChip, withoutContinueChip } from './continue-chip.utils'
import { continueWord } from './continue-word.utils'
import { useConversationActions } from './conversation-actions.hooks'
import { EMPTY_DRAFT } from './draft.utils'
import { applyDraft } from './field-bus'

type ContinueChipOptions = {
  conversation: Conversation | null
  draftKey: string
  /** Лента разговора; undefined - ещё читается: язык человека по ней. */
  items: readonly FeedItem[] | undefined
  /** Чтение ленты кончилось (прочиталась или нет): ждать её больше нечего. */
  feedSettled: boolean
}

/**
 * Чип «продолжить» в поле разговора, который оборвал уход IDE (ADR 0165). Главный процесс
 * помнит оборванное (Conversation.cutShort), поле - зеркало: due - чип в начало поля один раз
 * и отметка «предложено», чтобы ни смена вкладки, ни перезапуск не вернули его после крестика;
 * отметки нет - работу уже продолжили (с телефона, очередью, звонком), и чип, оставшийся в
 * черновике, уходит. Черновик читается из стора в момент решения: два поля одного разговора
 * не положат два чипа.
 */
export const useContinueChip = ({
  conversation,
  draftKey,
  items,
  feedSettled,
}: ContinueChipOptions) => {
  const actions = useConversationActions()
  const id = conversation?.id
  const cutShort = conversation?.cutShort
  // Лента меняется с каждым ходом, а слово нужно один раз - в момент, когда чип кладётся.
  const itemsRef = useRef(items)

  useLayoutEffect(() => {
    itemsRef.current = items
  })

  useEffect(() => {
    if (!id) return

    const draft = useComposerStore.getState().drafts[draftKey] ?? EMPTY_DRAFT
    const holds = holdsContinueChip(draft.tokens)

    if (cutShort === 'due' && feedSettled) {
      if (!holds) {
        const tokens = withContinueChip(draft.tokens, continueWord(itemsRef.current ?? []))

        applyDraft(draftKey, { tokens, quotes: draft.quotes })
      }

      void actions.continueOffered(id)
    } else if (cutShort === undefined && holds) {
      applyDraft(draftKey, { tokens: withoutContinueChip(draft.tokens), quotes: draft.quotes })
    }
  }, [id, cutShort, feedSettled, draftKey, actions])
}
