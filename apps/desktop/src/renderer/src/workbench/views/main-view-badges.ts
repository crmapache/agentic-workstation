import { inboxCount } from '@shared/inbox'

import { useProjectArtifacts } from '../../state/artifacts.queries'
import { useCalendar } from '../../state/calendar.queries'
import { useInbox } from '../../state/inbox.queries'
import type { MainViewId } from '../../state/layout.types'
import { askingCount, useScenarioQueues } from '../../state/scenarios.queries'
import { useTasks, waitingCount } from '../../state/tasks.queries'
import { useActiveProject } from '../../state/workspace.queries'

/**
 * Числа на иконках видов середины - то, что ждёт человека: прогоны сценариев и заданий с
 * вопросом, непрочитанные и ждущие ответа уведомления, накладки звонков впереди, страницы с новыми комментариями. Видно, даже
 * когда открыт другой вид (ADR 0039, 0069, 0114).
 */
export const useMainViewBadges = (): Partial<Record<MainViewId, number>> => {
  const { data: queues } = useScenarioQueues()
  const { data: tasks } = useTasks()
  const { data: inbox } = useInbox()
  const { data: calendar } = useCalendar()
  const { items: artifacts } = useProjectArtifacts()
  const project = useActiveProject()

  return {
    // Страницы проекта, где гости написали новое; о чужих говорит уведомление.
    artifacts: artifacts.filter((card) => card.fresh).length,
    scenarios: askingCount(queues, project?.rootPath),
    tasks: waitingCount(tasks, project?.rootPath),
    inbox: inbox ? inboxCount(inbox) : 0,
    // Накладки звонков впереди (ADR 0114): календарь общий, не проектный.
    calendar: calendar?.upcomingOverlaps ?? 0,
  }
}
