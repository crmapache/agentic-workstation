import type {
  TrackerOp,
  TrackerDue,
  TrackerCard,
  TrackerCode,
  TrackerList,
  TrackerBoard,
  TrackerGroup,
  TrackerSendCode,
} from '@shared/tracker'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/** Что правится в окне по центру: карточка, новая карточка, лист или колонка канбана. */
export type TrackerEditor =
  | { kind: 'card'; cardId: string }
  | { kind: 'newCard'; groupId: string }
  | { kind: 'list'; id: string }
  | { kind: 'group'; id: string }

/** Готовое правило повтора: от дня срока (неделя - его день недели, месяц - число, год - дата). */
export type RepeatPreset = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly'

/** Что отправляют в очередь сценариев: группу или одну карточку. */
export type TrackerSending = { kind: 'group'; groupId: string } | { kind: 'card'; cardId: string }

export type TrackerDialog = 'archive'

/** Вопрос «закрыть вместе с оставшимися подзадачами?» и куда вернуть ответ (ADR 0296). */
export type TrackerClosing = { cardId: string; answer: (closes: boolean) => void }

/**
 * К чему доску просят встать: карточка (найдена поиском, открыта кнопкой уведомления, названа в чате) или
 * группа - колонка, день (адрес в чате, ADR 0317). Каждая просьба - новый объект: то же можно показать
 * ещё раз.
 */
export type TrackerReveal = {
  id: string
  /** Только подсветить: страница остаётся, где была. */
  still?: boolean
  /** Окна карточки нет, есть только обводка: она держится до следующего нажатия, а не на время. */
  held?: boolean
}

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
  | { kind: 'card' | 'group' | 'comment' | 'subtask'; ids: string[]; projectId: string }
  | { kind: 'repeat'; due: TrackerDue; ops: TrackerOp[]; projectId: string }
  | { kind: 'sort'; title: string; why: string; op: TrackerOp | null; projectId: string }
  | null

/** Итог правки из окна: удалась ли, id созданного и доска после неё. */
export type TrackerApplied = { ok: boolean; created: string | null; board: TrackerBoard | null }

/** Узел доски по id (findNode) - со всеми родителями: кто ищет, берёт нужного. */
export type TrackerNode =
  | { kind: 'list'; list: TrackerList }
  | { kind: 'group'; group: TrackerGroup; list: TrackerList }
  | { kind: 'card'; card: TrackerCard; group: TrackerGroup; list: TrackerList }

/** Прогон сценария карточки меткой: тон состояния и его слово («Queued», «Failed»). */
export type RunBadge = { tone: BadgeTone; label: string }
