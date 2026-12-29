import type { ModelInfo, EffortLevel } from '@shared/conversation'

import type { AcpAgent } from './acp-agent'
import { optionOf } from './conversation/acp-options'
import type { AcpConfigOption } from './protocol/acp-types'

/**
 * Меню MODEL: варианты настройки модели агента в порядке меню драйвера (`lineup`), иначе в порядке
 * агента; уровни усилия - варианты настройки размышления (общие у всех моделей агента); «по
 * умолчанию» - текущая модель агента.
 */
export const acpMenuModels = (agent: AcpAgent, config: readonly AcpConfigOption[]): ModelInfo[] => {
  const model = optionOf(config, 'model')
  const thought = optionOf(config, 'thought_level')
  const efforts: EffortLevel[] = thought ? agent.effortsOf(thought) : []
  const models = (model?.options ?? []).map((option) => ({
    value: option.value,
    displayName: option.name,
    description: option.description ?? '',
    efforts,
    isDefault: option.value === model?.currentValue,
  }))

  return agent.lineup?.(models) ?? models
}
