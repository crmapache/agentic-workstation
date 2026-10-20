import { useTranslation } from 'react-i18next'

import { useScenarioLive, useScenariosView } from '../scenarios.queries'
import { useScenariosHub } from '../scenarios.store'
import { ScenarioEditor } from '../ScenarioEditor/ScenarioEditor'
import { ScenarioOverlay } from '../ScenarioOverlay/ScenarioOverlay'
import { NO_RUNS } from './ScenariosHub.constants'
import styles from './ScenariosHub.module.scss'
import type { ScenariosHubProps } from './ScenariosHub.types'
import { AsksStrip } from './parts/AsksStrip'
import { BandBar } from './parts/BandBar'
import { HubBand } from './parts/HubBand'
import { HubHeader } from './parts/HubHeader'
import { OutcomeStrip } from './parts/OutcomeStrip'

/**
 * Хаб сценариев проекта - вкладкой панели (ScenariosTab в ACC). Четыре вопроса полосами со
 * своими счётчиками: что есть, что идёт, что выстроено в очередь, что будет в свой час. Формы -
 * слоем поверх (ScenarioOverlay), открытый сценарий - редактором на всё место. Что открыто,
 * помнит стор: вкладка размонтируется от взгляда на соседнюю.
 */
export const ScenariosHub = ({ project }: ScenariosHubProps) => {
  const { t } = useTranslation()
  const hub = useScenariosHub(project.rootPath)
  const { data: view } = useScenariosView(project)
  const live = useScenarioLive(project).data ?? NO_RUNS

  return (
    <div className={styles.scenariosHub}>
      {hub.edit !== null ? (
        <div className={styles.editor}>
          <ScenarioEditor project={project} />
        </div>
      ) : (
        <>
          <HubHeader project={project} canShare={view?.canShare ?? true} />
          <BandBar project={project} band={hub.band} view={view} live={live} />
          <OutcomeStrip project={project} code={hub.outcome} />
          <div className={styles.body}>
            {view ? (
              <>
                <AsksStrip project={project} live={live} />
                <HubBand project={project} band={hub.band} view={view} live={live} />
              </>
            ) : (
              <span className={styles.loading}>{t('claudeCode.scenarios.hub.loading')}</span>
            )}
          </div>
        </>
      )}
      <ScenarioOverlay project={project} view={view} />
    </div>
  )
}
