import { panelTabId } from '@shared/claude-panel-tabs'
import type { RunNote } from '@shared/claude-scenario-runs'

import { isPastedImage } from '../draft.utils'
import { toldTokens } from '../scenarios-run.utils'

/**
 * Ключ черновика поля главному потоку - id вкладки прогона (как в ACC): черновик идёт той же
 * машиной, что у чата (composer.store, на диск без байтов), и не путается с разговорами.
 */
export const headDraftKey = (runId: string): string => panelTabId('scenarioRun', runId)

/**
 * Сколько вставленных картинок человек уже показал главному потоку этого прогона: номера
 * новых продолжают счёт, и «Image #3» позже - не «Image #1» прежнего сообщения.
 */
export const toldImageBase = (notes: readonly RunNote[]): number =>
  notes.reduce((sum, note) => {
    if (note.who !== 'person') return sum

    const pasted = (toldTokens(note) ?? []).filter(
      (token) => token.kind === 'chip' && isPastedImage(token.chip),
    )

    return sum + pasted.length
  }, 0)
