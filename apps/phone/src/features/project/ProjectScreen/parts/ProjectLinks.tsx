import {
  Timer,
  Search,
  History,
  KeyRound,
  Workflow,
  FolderKanban,
  GitCompareArrows,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import styles from '../ProjectScreen.module.scss'
import { useRouter } from '../../../../lib/router.store'
import { useDesk } from '../../../../state/desk.queries'
import { usePlanningRevisions } from '../../../../state/planning.queries'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/**
 * Дороги проекта дальше: прошлые разговоры (и у недавнего проекта - список читается и без
 * вкладки), доска трекера (ADR 0232; у IDE, которая её телефону даёт), а у открытого - поиск по
 * разговорам и сценарии с их историей и расписанием.
 */
export const ProjectLinks = ({
  agentId,
  projectKey,
  open,
}: {
  agentId: string
  projectKey: string
  open: boolean
}) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const planning = usePlanningRevisions(agentId)
  const desk = useDesk(agentId)

  return (
    <ListGroup label={t('project.more')}>
      <ListRow
        title={t('history.title')}
        leading={<History className={styles.rowIcon} aria-hidden />}
        onClick={() => navigate({ name: 'history', agentId, projectKey })}
      />
      {planning && (
        <ListRow
          title={t('tracker.title')}
          leading={<FolderKanban className={styles.rowIcon} aria-hidden />}
          onClick={() => navigate({ name: 'tracker', agentId, projectKey })}
        />
      )}
      {/* Задания живут на уровне IDE - и у недавнего проекта (ADR 0259). */}
      {desk && (
        <ListRow
          title={t('jobs.title')}
          leading={<Timer className={styles.rowIcon} aria-hidden />}
          onClick={() => navigate({ name: 'jobs', agentId, projectKey })}
        />
      )}
      {open && (
        <>
          <ListRow
            title={t('search.title')}
            leading={<Search className={styles.rowIcon} aria-hidden />}
            onClick={() => navigate({ name: 'search', agentId, projectKey })}
          />
          <ListRow
            title={t('scenarios.title')}
            leading={<Workflow className={styles.rowIcon} aria-hidden />}
            onClick={() => navigate({ name: 'scenarios', agentId, projectKey })}
          />
          {/* Хранилище и изменения - вид открытого проекта, как у окна (ADR 0260, 0261). */}
          {desk && (
            <>
              <ListRow
                title={t('vault.title')}
                leading={<KeyRound className={styles.rowIcon} aria-hidden />}
                onClick={() => navigate({ name: 'vault', agentId, projectKey })}
              />
              <ListRow
                title={t('changes.title')}
                leading={<GitCompareArrows className={styles.rowIcon} aria-hidden />}
                onClick={() => navigate({ name: 'changes', agentId, projectKey })}
              />
            </>
          )}
        </>
      )}
    </ListGroup>
  )
}
