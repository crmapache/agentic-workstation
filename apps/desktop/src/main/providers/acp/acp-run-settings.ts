import type { PermissionMode } from '@shared/conversation'
import { effortLevelOf } from '@shared/conversation'

import type { AcpAgent } from '../../acp/acp-agent'
import type { AcpProcess } from '../../acp/client/acp-process'
import type { AcpChoice, AcpSettingsTarget } from '../../acp/conversation/acp-options'
import { optionOf } from '../../acp/conversation/acp-options'
import type { AcpSessionSetup } from '../../acp/protocol/acp-types'
import type { SessionSpec } from '../../scenarios/engine/scenario-session'

/**
 * Настройки сессии прогона у агента перед каждым ходом (ADR 0085, 0092): из плана агент выходит
 * молча, поэтому модель, усилие и режим ставятся заново.
 */

/** Модель, усилие и режим прогона; модели, которой агент не знает, - модель агента. */
export const runChoice = (
  spec: Pick<SessionSpec, 'model' | 'effort'>,
  agent: AcpAgent,
  served: PermissionMode,
): AcpChoice => ({
  model: spec.model || null,
  effort: effortLevelOf(spec.effort),
  mode: agent.modeOf(served),
})

/** Сессия прогона для настроек: ответы агента о настройках ложатся в её setup. */
export const runSettings = (
  process: AcpProcess,
  sessionId: string,
  setup: AcpSessionSetup,
): AcpSettingsTarget => ({
  request: (method, params) => process.request(method, params),
  sessionId,
  setup,
  noteSetup: (next) => void Object.assign(setup, next),
})

/** Режим агента сейчас; пусто - неизвестен (вышел из плана молча), перед ходом - заново. */
export const noteRunMode = (setup: AcpSessionSetup, modeId: string): void => {
  const option = optionOf(setup.configOptions, 'mode')

  if (option) option.currentValue = modeId
  if (setup.modes) setup.modes.currentModeId = modeId
}
