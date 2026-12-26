import type { ChoiceOption } from '../ChoiceField/ChoiceField.types'

export type SearchMenuProps = {
  /** Что выбирают - имя меню для скринридера. */
  label: string
  /** Подпись поля поиска, она же подсказка в пустом поле: «City, country or time zone». */
  searchLabel: string
  /** Набранное; варианты под него подбирает тот, кто поставил меню. */
  query: string
  onQuery: (query: string) => void
  options: readonly ChoiceOption[]
  /** Отмеченные значения. */
  selected: readonly string[]
  /** Отмечают сколько нужно, меню не закрывается; без него выбор один и закрывает панель. */
  multiple?: boolean | undefined
  /** Не нашлось ничего: «Nothing found». */
  emptyLabel: string
  onPick: (value: string) => void
}
