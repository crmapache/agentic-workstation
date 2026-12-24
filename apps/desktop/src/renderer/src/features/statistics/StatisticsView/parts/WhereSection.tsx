import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { Section } from '@agentic-workstation/ui/Section'
import { Tabs } from '@agentic-workstation/ui/Tabs'

import { useHumanNote } from '../StatisticsView.hooks'
import styles from '../StatisticsView.module.scss'
import type { SectionProps } from '../StatisticsView.types'
import { whereRows } from '../StatisticsView.utils'
import { WHERE_ORDERS } from '../../statistics.constants'
import { useStatisticsStore } from '../../statistics.store'
import { projectOwner } from '../../../../state/project-avatar.utils'
import { useWorkspace, useActiveProject } from '../../../../state/workspace.queries'
import { StatisticsHelp } from './StatisticsHelp'
import { WhereList } from './WhereList'

/**
 * Где работает человек: его проекты списком, у каждого - время у окна и сообщения в чатах IDE.
 * Агенты тут ни при чём: проект, где они трудятся сами, внизу или его нет вовсе. Порядок и
 * полоса - по времени или по сообщениям, переключатель в шапке карточки.
 */
export const WhereSection = ({ data }: Pick<SectionProps, 'data'>) => {
  const { t } = useTranslation()
  const humanNote = useHumanNote(data.report, 'time')
  const order = useStatisticsStore((state) => state.whereOrder)
  const setOrder = useStatisticsStore((state) => state.setWhereOrder)
  const activeProject = useActiveProject()
  const { data: workspace } = useWorkspace()
  const rows = whereRows(
    data.report.personProjects,
    order,
    activeProject?.rootPath ?? null,
    (path) => projectOwner(path, workspace?.projects ?? [], t('projects.home')),
  )

  return (
    <Section
      title={t('statistics.where.title')}
      description={humanNote}
      help={<StatisticsHelp topic="where" />}>
      <Card
        title={t('statistics.where.projects')}
        actions={
          <Tabs
            label={t('statistics.where.order')}
            items={WHERE_ORDERS.map((id) => ({ id, label: t(`statistics.where.orders.${id}`) }))}
            value={order}
            onChange={setOrder}
          />
        }>
        {rows.length === 0 ? (
          <p className={styles.note}>{t('statistics.nothing')}</p>
        ) : (
          <WhereList rows={rows} />
        )}
      </Card>
    </Section>
  )
}
