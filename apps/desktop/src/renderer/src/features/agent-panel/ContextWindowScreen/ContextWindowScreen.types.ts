export type CustomWindowProps = {
  /** Сохранённое своё число; null - сейчас выбрано другое. */
  saved: number | null
  /** Поле открыл сам человек строкой Custom - курсор сразу в нём. */
  autoFocus: boolean
  onSave: (tokens: number) => void
}
