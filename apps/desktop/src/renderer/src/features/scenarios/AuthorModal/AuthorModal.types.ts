import type { ScenarioWriting } from '@shared/scenario-view'
import type { ScenarioScope } from '@shared/scenarios'

import type { ScenariosTabProps } from '../ScenariosView/ScenariosView.types'

export type AuthorState = {
  description: string
  /** Выбранная полка; null - не выбирали: проектная, если она есть. */
  scope: ScenarioScope | null
}

export type AuthorStore = AuthorState & {
  update: (patch: Partial<AuthorState>) => void
  reset: () => void
}

export type AuthorModalProps = ScenariosTabProps & {
  /** Отказ письма ИИ, открытый по Edit на плашке (ADR 0213); иначе null. */
  seed: ScenarioWriting | null
}

/** Вариант выбора строкой: что выбирают и что из этого выйдет. */
export type ChoiceRow<Id extends string> = {
  id: Id
  label: string
  note: string
  disabled?: boolean | undefined
}

export type ChoiceRowsProps<Id extends string> = {
  /** Заголовок раздела над строками и имя группы для скринридера. */
  label: string
  items: readonly ChoiceRow<Id>[]
  value: Id
  onChange: (id: Id) => void
}
