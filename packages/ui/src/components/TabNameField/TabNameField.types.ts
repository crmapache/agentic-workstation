export type TabNameFieldProps = {
  /** Нынешнее имя: стоит в поле выделенным. */
  title: string
  /** Подпись поля для чтения с экрана. */
  label: string
  maxLength: number
  /** Набранное имя или null - отменили; byKey - Enter или Esc, а не уход фокуса. */
  onDone: (name: string | null, byKey: boolean) => void
}
