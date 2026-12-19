import clsx from 'clsx'
import { Bell, FolderOpen, ListChecks, CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'

import { useRouter } from '../../lib/router.store'
import type { Route } from '../../lib/routes'
import { useInboxSummary } from '../../state/inbox.queries'
import { useTrackerTasks } from '../../state/planning.queries'
import { useMachines } from '../../state/remote.queries'
import styles from './TabBar.module.scss'
import type { TabId } from './TabBar.types'
import { tasksDueCount } from './TabBar.utils'

/**
 * Нижние вкладки верхних экранов (ADR 0232): проекты IDE, календарь, задачи и уведомления машины
 * (ADR 0245) - в одно касание. Вкладка меняет экран на месте (replace): переходы между вкладками не
 * копятся в истории, «назад» с календаря ведёт к проектам. Машина вкладок - та, чей экран открыт,
 * иначе первая спаренная. На Tasks - меткой сколько задач на сегодня и просрочено, на Inbox -
 * сколько уведомлений ждёт, то же число, что на колокольчике окна.
 */
export const TabBar = ({ current, agentId }: { current: TabId; agentId?: string | undefined }) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const machines = useMachines().data ?? []
  const target = agentId ?? machines.find((machine) => !machine.revoked)?.agentId ?? null
  const due = tasksDueCount(useTrackerTasks(target).data?.tasks ?? [], new Date())
  const waiting = useInboxSummary(target)?.count ?? 0

  if (!target) return null

  const routes: Record<TabId, Route> = {
    projects: { name: 'machines' },
    calendar: { name: 'calendar', agentId: target },
    tasks: { name: 'tasks', agentId: target },
    notices: { name: 'notices', agentId: target },
  }
  const items = [
    { id: 'projects', icon: FolderOpen, count: 0, counted: 'tabs.withDue' },
    { id: 'calendar', icon: CalendarDays, count: 0, counted: 'tabs.withDue' },
    { id: 'tasks', icon: ListChecks, count: due, counted: 'tabs.withDue' },
    { id: 'notices', icon: Bell, count: waiting, counted: 'tabs.withWaiting' },
  ] as const

  return (
    <nav
      className={styles.bar}
      aria-label={t('tabs.label')}
      data-align-ignore="вкладка - значок над подписью: подпись стоит под значком, а не по середине полосы">
      {items.map(({ id, icon: Icon, count, counted }) => (
        <button
          key={id}
          type="button"
          className={clsx(styles.tab, id === current && styles.current)}
          aria-current={id === current ? 'page' : undefined}
          aria-label={count > 0 ? t(counted, { tab: t(`tabs.${id}`), count }) : undefined}
          onClick={() => id !== current && navigate(routes[id], { replace: true })}>
          <Icon className={styles.icon} aria-hidden />
          <span className={styles.caption}>
            <span className={styles.label}>{t(`tabs.${id}`)}</span>
            {count > 0 && (
              <Badge tone="accent" variant="soft">
                {count}
              </Badge>
            )}
          </span>
        </button>
      ))}
    </nav>
  )
}
