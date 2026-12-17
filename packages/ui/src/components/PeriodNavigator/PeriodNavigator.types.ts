import type { DatePickerProps } from '../DatePicker/DatePicker.types'

/** Шаг листания: соседний период той же длины назад или вперёд. */
export type PeriodStep = -1 | 1

export type PeriodNavigatorProps = Omit<DatePickerProps, 'onChange' | 'autoFocus'> & {
  /** Период словами - так он стоит на кнопке календаря: «Dec 14 - Dec 20», «November 2026». */
  label: string
  /** Что выбирают календарём - для скринридера: «Pick a day». */
  pickLabel: string
  todayLabel: string
  /** Подписи стрелок, они же подсказки: «Previous week», «Next week». */
  previousLabel: string
  nextLabel: string
  /** На экране уже сегодняшний период: «Today» серая, нажимать незачем. */
  atToday?: boolean | undefined
  /** Есть куда листать назад и вперёд (раньше данных и позже сегодня - некуда). По умолчанию да. */
  hasPrevious?: boolean | undefined
  hasNext?: boolean | undefined
  onToday: () => void
  onStep: (step: PeriodStep) => void
  /** День из календаря; календарь закрывается сам. */
  onPick: (day: number) => void
}
