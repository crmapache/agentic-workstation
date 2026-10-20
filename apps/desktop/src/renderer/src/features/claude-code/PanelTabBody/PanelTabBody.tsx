import { ScenarioRunView } from '../ScenarioRunView/ScenarioRunView'
import { ScenariosHub } from '../ScenariosHub/ScenariosHub'
import { StatisticsView } from '../StatisticsView/StatisticsView'
import type { PanelTabBodyProps } from './PanelTabBody.types'

/**
 * Экран вкладки панели на месте разговора - по её виду: статистика, хаб сценариев или прогон.
 * Вкладка прогона без id прогона не рождается (главный процесс такую не заводит).
 */
export const PanelTabBody = ({ project, tab }: PanelTabBodyProps) => {
  if (tab.kind === 'scenarios') return <ScenariosHub project={project} />
  if (tab.kind === 'scenarioRun')
    return <ScenarioRunView key={tab.key} project={project} runId={tab.key ?? ''} />

  return <StatisticsView project={project} />
}
