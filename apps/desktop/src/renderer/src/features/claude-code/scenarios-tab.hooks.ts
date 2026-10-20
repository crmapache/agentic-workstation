import { useTranslation } from 'react-i18next'

import type { PanelTab } from '@shared/claude-panel-tabs'
import { answerLabel } from '@shared/claude-scenario-rules'

import { hubTone, runTone } from './scenarios-runs.utils'
import { MARK_CHARS } from './scenarios.constants'
import { useScenarioLive, useScenariosView } from './scenarios.queries'
import type { DotState } from './StatusDot/StatusDot.types'

/** Как выглядит вкладка сценариев в полосе: подпись (null - из i18n), точка и подсказка. */
export type ScenarioTabLook = { label: string | null; dot: DotState; hint: string }

const dotOf = (tone: ReturnType<typeof runTone>): DotState => (tone === 'failed' ? 'crashed' : tone)

/**
 * Точка и подпись вкладки хаба и вкладки прогона (runDot / liveDot в ACC). Источник - живой
 * список: по нему идущий прогон не стоит «starting» до конца; законченный и открытый из истории
 * живой список отпустил - тогда диск. У хаба - самое срочное из идущих, зелёным он не бывает.
 */
export const useScenarioTabLook = (projectId: string, tab: PanelTab): ScenarioTabLook | null => {
  const { t } = useTranslation()
  const project = { id: projectId, rootPath: tab.projectPath }
  const isScenarios = tab.kind === 'scenarios' || tab.kind === 'scenarioRun'
  const live = useScenarioLive(project, isScenarios).data ?? []
  const view = useScenariosView(project, tab.kind === 'scenarioRun').data

  if (tab.kind === 'scenarios') {
    const dot = dotOf(hubTone(live))

    return { label: null, dot, hint: t('claudeCode.scenarios.tab') }
  }

  if (tab.kind !== 'scenarioRun') return null

  const going = live.find((run) => run.id === tab.key)
  const run = going ?? view?.runs.find((one) => one.id === tab.key)

  if (!run) return { label: null, dot: 'idle', hint: t('claudeCode.scenarios.runTab') }

  const twin = live.some((one) => one.id !== run.id && one.scenarioId === run.scenarioId)
  const mark = twin ? answerLabel(run.inputs, MARK_CHARS) : ''
  const label = mark ? `${run.scenarioName} - ${mark}` : run.scenarioName
  const words = run.limit
    ? t('claudeCode.scenarios.states.limit')
    : t(`claudeCode.scenarios.states.${run.state}`)

  return { label, dot: dotOf(runTone(run, Boolean(going))), hint: `${label} · ${words}` }
}
