import type {
  TrackerOp,
  TrackerDue,
  TrackerCard,
  TrackerCode,
  TrackerFlow,
  TrackerBoard,
  TrackerGroup,
  TrackerProject,
  TrackerSendCode,
} from '@shared/tracker'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/** Что правится в окне по центру: карточка, новая карточка или заголовок проекта, потока, группы. */
export type TrackerEditor =
  | { kind: 'card'; cardId: string }
  | { kind: 'newCard'; groupId: string }
  | { kind: 'project'; id: string | null }
  | { kind: 'flow'; id: string | null; projectId: string }
  | { kind: 'group'; id: string | null; flowId: string }

/** Готовое правило повтора: от дня срока (неделя - его день недели, месяц - число, год - дата). */
export type RepeatPreset = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly'

/** Что отправляют в очередь сценариев: группу или одну карточку. */
export type TrackerSending = { kind: 'group'; groupId: string } | { kind: 'card'; cardId: string }

export type TrackerDialog = 'archive'

/**
 * Карточка, к которой доску просят встать: найдена поиском или открыта кнопкой уведомления. Каждая
 * просьба - новый объект: ту же карточку можно показать ещё раз.
 */
export type TrackerReveal = { cardId: string }

/** Почему не вышла правка или отправка в очередь - уведомлением в углу окна. */
export type TrackerFailure = TrackerCode | TrackerSendCode

/**
 * Только что сделанное, что можно вернуть, - карточка в углу с «Undo». Удалённое (kind - чем
 * было) возвращает undelete; повторяющаяся карточка, отмеченная сделанной, - правки ops (прежний
 * срок и сделанные задачи, которые её ждали), due - её новый срок для подписи. projectId - проект IDE, где
 * правили: «Undo» после перехода в другой проект возвращает туда, а не в открытый. Сортировка ИИ
 * (ADR 0275) - название группы, почему такой порядок и правка, которая вернёт прежний (null - он уже
 * был верным).
 */
export type TrackerUndo =
  | { kind: 'card' | 'group' | 'flow' | 'comment'; ids: string[]; projectId: string }
  | { kind: 'repeat'; due: TrackerDue; ops: TrackerOp[]; projectId: string }
  | { kind: 'sort'; title: string; why: string; op: TrackerOp | null; projectId: string }
  | null

/** Итог правки из окна: удалась ли, id созданного и доска после неё. */
export type TrackerApplied = { ok: boolean; created: string | null; board: TrackerBoard | null }

/** Узел доски по id (findNode) - со всеми родителями: кто ищет, берёт нужного. */
export type TrackerNode =
  | { kind: 'project'; project: TrackerProject }
  | { kind: 'flow'; flow: TrackerFlow; project: TrackerProject }
  | { kind: 'group'; group: TrackerGroup; flow: TrackerFlow; project: TrackerProject }
  | {
      kind: 'card'
      card: TrackerCard
      group: TrackerGroup
      flow: TrackerFlow
      project: TrackerProject
    }

/** Прогон сценария карточки меткой: тон состояния и его слово («Queued», «Failed»). */
export type RunBadge = { tone: BadgeTone; label: string }
