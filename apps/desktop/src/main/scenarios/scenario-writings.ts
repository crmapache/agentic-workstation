import type {
  ScenarioWriting,
  ScenarioWritingAsk,
  ScenarioWritingFailure,
} from '@shared/scenario-view'

import { AiWritings } from '../agents/ai-writings'
import type { ScenarioShelves } from './scenario-shelves'

/** Чем пишется и куда кладётся сценарий: черновик провайдера служебного ИИ и полка проекта. */
export type ScenarioWritingsHost = {
  shelves: Pick<ScenarioShelves, 'draft' | 'cancelDraft' | 'save'>
  onChange: (writings: ScenarioWriting[]) => void
  now: () => number
}

/**
 * Сценарии, которые ИИ пишет в фоне (ADR 0213): окно «New scenario» закрывается сразу, над
 * полками проекта стоит плашка с отменой, а написанное встаёт на выбранную полку само - править
 * его человек может потом в редакторе. Черновик пишет провайдер служебного ИИ (как и раньше),
 * сохраняет полка тем же путём, что Save редактора. Плашки и повтор - общие (AiWritings).
 */
export const scenarioWritings = ({ shelves, onChange, now }: ScenarioWritingsHost) =>
  new AiWritings<ScenarioWritingAsk, ScenarioWritingFailure>({
    write: async (id, { projectPath, description, scope }, alive) => {
      const drafted = await shelves.draft(projectPath, id, description, scope)

      if (!drafted.ok) {
        return drafted.cancelled
          ? { cancelled: true }
          : { failure: { kind: 'draft', error: drafted.error } }
      }

      if (!alive()) return { cancelled: true }

      const saved = await shelves.save(projectPath, drafted.scenario, drafted.scenario.scope)

      return saved.ok ? { done: true } : { failure: { kind: 'save', code: saved.code } }
    },
    cancel: (id) => shelves.cancelDraft(id),
    crashed: { kind: 'draft', error: 'failed' },
    onChange,
    now,
  })

export type ScenarioWritings = ReturnType<typeof scenarioWritings>
