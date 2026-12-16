import type { PermissionMode } from '@shared/conversation'
import { PERMISSION_MODES } from '@shared/conversation'
import type { Scenario, ScenarioScope } from '@shared/scenarios'

import { ArgumentError } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { freshId, scopeOf } from '../../../scenarios/store/scenario-parse'
import { isWithin, isPermissionMode } from './mode-freedom'

/** Полка из аргументов; не названа - проектная. */
export const scopeArg = (args: Record<string, unknown>): ScenarioScope => scopeOf(args['scope'])

/** День недели раза в неделю: 1-7, воскресенье - 7; 0 у cron и getDay - ошибка, а не понедельник. */
export const weekdayArg = (args: Record<string, unknown>): number => {
  const day = args['weekday'] ?? 1

  if (!Number.isInteger(day) || (day as number) < 1 || (day as number) > 7) {
    throw new ArgumentError('"weekday" is 1 Monday ... 7 Sunday')
  }

  return day as number
}

/**
 * Полка записи: названная - она (перенос между полками - только так); не названа - та, что в
 * самом объекте (его отдал get_scenario), иначе та, где сценарий с этим id уже лежит. Иначе запись
 * молча увела бы личный сценарий в репозиторий и стёрла бы его с личной полки.
 */
export const shelfToSave = async (
  args: Record<string, unknown>,
  raw: Record<string, unknown> | undefined,
  path: string,
  ports: WorkstationPorts,
): Promise<ScenarioScope> => {
  if (args['scope'] !== undefined) return scopeArg(args)
  if (raw?.['scope'] === 'user' || raw?.['scope'] === 'project') return raw['scope']

  const id = typeof raw?.['id'] === 'string' ? raw['id'] : ''
  const personal = id ? await ports.scenarios.fetch(path, id, 'user') : null

  return personal ? 'user' : 'project'
}

const modesOf = (scenario: Scenario): string[] => [
  scenario.head.permissionMode,
  ...scenario.stages.flatMap((stage) => stage.cards.map((card) => card.permissionMode)),
]

/**
 * Режимы сценария у провайдера: его режимы без `auto` - решение классификатора за человека в
 * прогоне без присмотра не даётся (как в редакторе сценария). Панели нет - режимы сценария Claude.
 */
const scenarioModes = (modes: readonly PermissionMode[] | undefined): PermissionMode[] =>
  (modes ?? PERMISSION_MODES).filter((mode) => mode !== 'auto')

/**
 * Режим, который агент ставит сценарию (ADR 0214): любой режим сценария не свободнее режима новых
 * вкладок человека у провайдера сценария в этом проекте - как у задания (ADR 0121); «спрашивать» и
 * план - всегда. Новые вкладки без вопросов - и сценарий от агента может работать без вопросов.
 * Режимы, которые уже стоят в этом сценарии на любой полке, - решение человека, правка их не трогает.
 */
export const checkModes = async (scenario: Scenario, path: string, ports: WorkstationPorts) => {
  const stored = scenario.id
    ? await Promise.all([
        ports.scenarios.fetch(path, scenario.id, 'project'),
        ports.scenarios.fetch(path, scenario.id, 'user'),
      ])
    : []
  const kept = new Set(stored.flatMap((one) => (one ? modesOf(one) : [])))
  const { provider } = scenario.head
  const port = ports.panels().find((one) => one.provider === provider)
  const human = await port?.newTabMode?.(path)
  const ceiling = human && !isWithin(human, 'default') ? human : 'default'
  const fits = (mode: string) =>
    mode === '' || (isPermissionMode(mode) && mode !== 'auto' && isWithin(mode, ceiling))
  const raised = modesOf(scenario).find((mode) => !kept.has(mode) && !fits(mode))

  if (raised) {
    const allowed = scenarioModes(port?.info()?.modes).filter((mode) => isWithin(mode, ceiling))

    throw new ArgumentError(
      `Only the person sets permission mode ${raised} in a scenario, in its editor: the person's mode for new chats of ${provider} is ${ceiling}, and auto is not for scenarios. You can set ${allowed.join(', ')}.`,
    )
  }
}

/** У этапов, карточек, вводов и слотов без id - свой id: модель пишет сценарий без них. */
export const withIds = (scenario: Scenario): Scenario => {
  const own = (id: string) => id || freshId()

  return {
    ...scenario,
    inputs: scenario.inputs.map((input) => ({ ...input, id: own(input.id) })),
    stages: scenario.stages.map((stage) => ({
      ...stage,
      id: own(stage.id),
      cards: stage.cards.map((card) => ({
        ...card,
        id: own(card.id),
        slots: card.slots.map((slot) => ({ ...slot, id: own(slot.id) })),
      })),
    })),
  }
}
