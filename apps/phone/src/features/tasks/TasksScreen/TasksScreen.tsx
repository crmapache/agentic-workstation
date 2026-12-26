import { ListX, ListChecks } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Notice } from '@agentic-workstation/ui/Notice'
import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { ChipStrip } from '../../../shell/ChipStrip/ChipStrip'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { MachinePicker } from '../../../shell/MachinePicker/MachinePicker'
import { Screen } from '../../../shell/Screen/Screen'
import { TabBar } from '../../../shell/TabBar/TabBar'
import { useTasksScreen } from './TasksScreen.hooks'
import { BucketSection } from './parts/BucketSection'

/**
 * Задачи машины - вкладка телефона (ADR 0232): открытые задачи всех досок трекера, разложенные по
 * срокам относительно сегодня. Это список «что делать», а не доска: порядок колонок - на доске
 * проекта. Только чтение.
 */
export const TasksScreen = ({ route }: { route: RouteOf<'tasks'> }) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const screen = useTasksScreen(route)
  const { tasks, agentId } = screen
  const data = tasks.data

  return (
    <Screen
      title={t('tasks.title')}
      subtitle={data ? t('tasks.open', { count: screen.total }) : screen.machine}
      back={false}
      agentId={agentId}
      banner={
        <>
          <MachinePicker
            agentId={agentId}
            onPick={(other) => navigate({ name: 'tasks', agentId: other }, { replace: true })}
          />
          {screen.chips.length > 1 && (
            <ChipStrip label={t('tasks.filter')}>
              <ToggleChip
                size="touch"
                label={t('tasks.all')}
                pressed={screen.filter === null}
                onChange={() => screen.handlePick(null)}
              />
              {screen.chips.map((chip) => (
                <ToggleChip
                  key={chip.projectKey}
                  size="touch"
                  label={t('tasks.chip', { name: chip.name, count: chip.count })}
                  pressed={screen.filter === chip.projectKey}
                  onChange={() => screen.handlePick(chip.projectKey)}
                />
              ))}
            </ChipStrip>
          )}
        </>
      }
      tabs={<TabBar current="tasks" agentId={agentId} />}>
      {!screen.supported && (
        <EmptyState
          icon={ListX}
          title={t('planning.oldIde.title')}
          description={t('planning.oldIde.description')}
        />
      )}
      {screen.supported && !data && !tasks.isError && (
        <LinkWait agentId={agentId} label={t('tasks.loading')} />
      )}
      {tasks.isError && !data && (
        <LoadFailed error={tasks.error} onRetry={() => void tasks.refetch()} />
      )}
      {data?.cut && <Notice tone="warning">{t('tasks.cut')}</Notice>}
      {data && screen.groups.length === 0 && (
        <EmptyState
          icon={ListChecks}
          title={t('tasks.empty.title')}
          description={t('tasks.empty.description')}
        />
      )}
      {data &&
        screen.groups.map((group) => (
          <BucketSection
            key={group.bucket}
            group={group}
            today={screen.today}
            clock={data.clock}
            placeOf={(task) =>
              [
                screen.filter ? null : screen.nameOf(task.projectKey),
                task.place.flow || task.place.project,
              ]
                .filter(Boolean)
                .join(' · ')
            }
            onOpen={(task) => screen.handleOpen(task.projectKey, task.id)}
          />
        ))}
    </Screen>
  )
}
