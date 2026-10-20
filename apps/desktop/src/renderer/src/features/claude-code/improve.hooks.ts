import { useMemo } from 'react'

import type { ImproveOutcome } from '@shared/claude-draft'

import { invoke } from '../../lib/ipc'
import { useComposerStore } from './composer.store'
import type { DraftEdit, ComposerDraft } from './draft.types'
import { applyDraft } from './field-bus'
import {
  improveShown,
  improveLanded,
  improveResult,
  improvePayload,
  improveRequest,
  improveStarted,
  improveTakenBack,
} from './improve.utils'

const FAILED: ImproveOutcome = { ok: false, reason: 'failed' }

/**
 * Кнопка «улучшить промпт» вкладки (как в ACC): черновик переписывает отдельный запуск
 * CLI, ответ встаёт в поле одним шагом отмены, над полем - «Back to what you wrote».
 * Второе нажатие - от исходника, с отвергнутыми вариантами. Состояние - в
 * composer.store: ответ, пришедший на другую вкладку, ляжет в её черновик.
 */
export const useImprove = (
  projectId: string,
  key: string,
  draft: ComposerDraft,
  isShell: boolean,
) => {
  const state = useComposerStore((store) => store.improve[key])
  const setImprove = useComposerStore((store) => store.setImprove)
  const request = useMemo(
    () => (isShell ? null : improveRequest(draft.tokens)),
    [draft.tokens, isShell],
  )

  const run = async () => {
    if (!request || state?.running) return

    const chain = improveStarted(state?.chain, request, draft.tokens)
    const sentFrom = draft.tokens

    setImprove(key, () => ({ running: true, chain, note: null }))

    const outcome = await invoke('claude:improvePrompt', {
      projectId,
      ...improvePayload(chain),
    }).catch(() => FAILED)
    const current = useComposerStore.getState().drafts[key]
    const next = outcome.ok ? improveResult(chain.source, outcome.text) : null

    if (!outcome.ok) return setImprove(key, () => ({ running: false, chain, note: outcome.reason }))
    // Черновик ушёл вперёд (отправили, дописали руками) - ответ не к месту.
    if ((current?.tokens ?? []) !== sentFrom) {
      return setImprove(key, () => ({ running: false, chain, note: 'changed' }))
    }
    if (!next) return setImprove(key, () => ({ running: false, chain, note: 'empty' }))

    setImprove(key, () => ({
      running: false,
      chain: improveLanded(chain, outcome.text),
      note: null,
    }))
    applyDraft(key, { tokens: next, quotes: current?.quotes ?? [] }, 'improve')
  }

  /** Назад к своим словам: отвергнутое помнится, следующее нажатие зайдёт иначе. */
  const restore = () => {
    const chain = state?.chain

    if (!chain) return

    setImprove(key, (value) =>
      value ? { ...value, chain: improveTakenBack(chain), note: null } : null,
    )
    applyDraft(key, { tokens: chain.before, quotes: draft.quotes }, 'improve')
  }

  /** Правка поля: рукой - цепочка кончается; шаг отмены - меняется только «что на экране». */
  const onEdit = (edit: DraftEdit, tokens: ComposerDraft['tokens']) => {
    if (!state || state.running || edit === 'improve' || edit === 'renumber') return

    if (edit === 'history' && state.chain) {
      const chain = improveShown(state.chain, tokens)

      setImprove(key, (value) => (value ? { ...value, chain } : null))
    } else if (edit === 'hand') {
      setImprove(key, () => null)
    }
  }

  return {
    canImprove: request !== null,
    running: state?.running ?? false,
    retry: state?.chain?.applied ?? false,
    canRestore: Boolean(state?.chain?.applied) && !state?.running,
    note: state?.note ?? null,
    run,
    restore,
    onEdit,
  }
}
