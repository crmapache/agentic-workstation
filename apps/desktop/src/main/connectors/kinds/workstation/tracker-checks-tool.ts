import type { TrackerDue, TrackerCard } from '@shared/tracker'
import { cardLink } from '@shared/tracker-link'
import { dateOfDay, todayNumber } from '@shared/tracker-repeat'
import { openSubtasks } from '@shared/tracker-subtasks'

import type { NativeTool } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { trackerPlaceOf } from './tracker-args'
import { dueWords, isOverdue } from './tracker-comment-views'
import { PROJECT_ARG } from './workstation-args'

/** Где лежит карточка пункта: лист и колонка или день. */
type Placed = { card: TrackerCard; where: string }

type Check = { overdue?: true; today?: true; due?: string }

/** Срок пункта и насколько он горит. */
const dayView = (due: TrackerDue | null, today: string): Check => ({
  ...(due && { due: dueWords(due) }),
  ...(due && isOverdue(due) && { overdue: true as const }),
  ...(due && due.date === today && { today: true as const }),
})

const cardPart = ({ card, where }: Placed) => ({
  card: { id: card.id, number: card.number, title: card.title, link: cardLink(card.id) },
  where,
})

/** Просроченные, потом по сроку, без срока - последними. */
const byUrgency = (a: Check, b: Check): number =>
  Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) ||
  Number(!a.due) - Number(!b.due) ||
  (a.due ?? '').localeCompare(b.due ?? '')

/**
 * Что на доске делать и проверять по дням - одним вызовом (ADR 0237, 0296): неотмеченные подзадачи со
 * своим днём или с «ждём» и открытые комментарии прежних досок. Подзадача без своего дня идёт по
 * сроку карточки - его и так видно на доске.
 */
export const TRACKER_CHECKS_TOOL: NativeTool<WorkstationPorts> = {
  name: 'tracker_checks',
  description: [
    'What is to do or check by date on a board in one call: subtasks left with their own day or waiting for someone (subtask_id, waits_for), and open comments of older boards (comment_id). Overdue first, then by due, then those without a date.',
    'For a daily summary: no need to open every card. due_only: true - only what is overdue or due today.',
  ].join(' '),
  access: 'read',
  inputSchema: {
    type: 'object',
    properties: {
      project: PROJECT_ARG,
      due_only: { type: 'boolean', description: 'Only overdue and today. Default false.' },
    },
  },
  run: async (args, ports, call) => {
    const place = trackerPlaceOf(args, call, ports)
    const board = await ports.tracker.board(place)
    const today = dateOfDay(todayNumber(Date.now()))
    const placed: Placed[] = board.lists.flatMap((list) =>
      list.groups.flatMap((group) =>
        group.tasks.map((card) => ({ card, where: `${list.title} / ${group.title}` })),
      ),
    )
    const subtasks = placed
      .filter(({ card }) => !card.done)
      .flatMap((one) =>
        openSubtasks(one.card.subtasks)
          .filter(({ due, waits }) => due !== null || waits !== '')
          .map(({ id, due, text, waits }) => ({
            subtask_id: id,
            ...dayView(due, today),
            text,
            ...(waits && { waits_for: waits }),
            ...cardPart(one),
          })),
      )
    const comments = await Promise.all(
      placed
        .filter(({ card }) => card.checks.open > 0)
        .map(async (one) =>
          ((await ports.tracker.comments(place, one.card.id)) ?? [])
            .filter((comment) => comment.status === 'open')
            .map(({ id, due, text }) => ({
              comment_id: id,
              ...dayView(due, today),
              text,
              ...cardPart(one),
            })),
        ),
    )

    return {
      project_path: board.projectPath,
      checks: [...subtasks, ...comments.flat()]
        .filter((one) => args['due_only'] !== true || one.overdue || one.today)
        .sort(byUrgency),
    }
  },
}
