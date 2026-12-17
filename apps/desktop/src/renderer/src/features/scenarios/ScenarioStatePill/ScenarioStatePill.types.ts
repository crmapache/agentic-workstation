import type { RunState, StepState } from '@shared/scenario-runs'

import type { BadgeSize } from '@agentic-workstation/ui/Badge.types'

/** Состояние прогона или шага: у них разные слова для одного состояния. */
export type ScenarioStatePillProps = (
  | {
      of: 'run'
      state: RunState
      /** Прогон стоит на лимите - пауза не человека. */
      limited?: boolean | undefined
    }
  | { of: 'step'; state: StepState; limited?: undefined }
) & {
  /** sm - в строке рядом с текстом sm (имя сценария в строке очереди), чтобы не стоять мельче. */
  size?: BadgeSize | undefined
}
