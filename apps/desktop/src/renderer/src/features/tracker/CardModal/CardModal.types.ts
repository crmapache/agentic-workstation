import type { Scenario } from '@shared/scenarios'
import type {
  TrackerDue,
  TrackerCard,
  TrackerBoard,
  TrackerRepeat,
  TrackerObstacle,
  TrackerPriority,
  TrackerScenario,
} from '@shared/tracker'
import type { TrackerSubtask } from '@shared/tracker-subtasks'

import type { SubtaskActions } from '../SubtaskEditor/SubtaskEditor.types'

/**
 * Открытая карточка или новая: в какую группу. board - доска, из которой выбирают, кого карточка
 * ждёт (ADR 0230).
 */
export type CardModalProps = (
  { mode: 'edit'; card: TrackerCard } | { mode: 'new'; groupId: string }
) & { board: TrackerBoard }

/** Поля формы карточки - то, что уйдёт правкой по «Save». */
export type CardForm = {
  title: string
  subtitle: string
  description: string
  due: TrackerDue | null
  repeat: TrackerRepeat | null
  priority: TrackerPriority
  doing: boolean
  done: boolean
  scenario: TrackerScenario | null
  /** Кого карточка ждёт (ADR 0230): id карточек доски по порядку. */
  blockedBy: string[]
  /** Чего ещё она ждёт, словами (ADR 0274): по порядку появления. */
  obstacles: TrackerObstacle[]
  autoRun: boolean
}

/** Статус карточки в форме (ADR 0158): отметки «в работе» и «сделано» одним выбором. */
export type CardStatus = 'todo' | 'doing' | 'done'

export type CardFormApi = CardForm & {
  set: <K extends keyof CardForm>(key: K, value: CardForm[K]) => void
  /** Начать правку с этих полей: они же - снимок, с которым сравнивает changed. */
  begin: (fields: CardForm) => void
  /** Поля, которые человек поменял с открытия окна. */
  changed: () => Partial<CardForm>
  /** Все поля - для новой карточки. */
  all: () => CardForm
}

export type DueFieldsProps = { form: CardFormApi; today: number }

export type PriorityFieldProps = { form: CardFormApi }

export type StatusFieldProps = { form: CardFormApi }

export type ScenarioFieldsProps = { form: CardFormApi; scenarios: readonly Scenario[] }

export type ProviderFieldProps = { form: CardFormApi; scenario: Scenario | null }

export type RepeatFieldProps = { form: CardFormApi; today: number; now: number }

/** today - `YYYY-MM-DD`: срок правилу без срока ставится от него. */
export type RepeatCustomProps = { form: CardFormApi; repeat: TrackerRepeat; today: string }

/** card - открытая карточка (null - новая): прошлый отказ и «на этот срок уже уходила». */
export type AutoRunFieldProps = { form: CardFormApi; card: TrackerCard | null; now: number }

/**
 * Тело окна в правке: поля карточки; card - открытая (null - новая). drafts - подзадачи новой: у
 * открытой они правятся на чтении, сразу и по одной (ADR 0296).
 */
export type CardFieldsProps = {
  drafts: TrackerSubtask[]
  draftActions: SubtaskActions
  form: CardFormApi
  scenarios: readonly Scenario[]
  board: TrackerBoard
  card: TrackerCard | null
  today: number
  now: number
  isLocked: boolean
}

/** Тело окна на чтение; onToggleDone - галочка «сделано», как на плитке. */
export type CardViewProps = { card: TrackerCard; today: number; onToggleDone: () => void }

/** Свойства карточки строками на чтение. */
export type CardFactsProps = { card: TrackerCard; today: number }

export type CardDescriptionProps = { text: string }

export type DescriptionLineProps = { text: string }

/**
 * Низ окна: в правке - Cancel и Save (Add у новой), на чтение - Edit. send - кнопка отправки в
 * очередь у карточки со сценарием (null - нет сценария).
 */
export type CardFooterProps = {
  editing: boolean
  isNew: boolean
  canSave: boolean
  send: { disabled: boolean } | null
  onDelete: () => void
  onSend: () => void
  onEdit: () => void
  onCancel: () => void
  onSave: () => void
}

/** Блок описания на чтение: абзац (строки с переносами), заголовок или список. */
export type DescriptionBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; ordered: boolean; start: number; items: string[] }

/**
 * Кусок строки описания на чтение: текст, адрес сайта, код в обратных кавычках или жирное. У
 * ссылки с подписью (`[сообщение](https://...)`) href - адрес, text - подпись; у голого адреса
 * href нет - адрес и есть текст.
 */
export type DescriptionPiece = {
  kind: 'text' | 'link' | 'code' | 'strong'
  text: string
  href?: string | undefined
}
