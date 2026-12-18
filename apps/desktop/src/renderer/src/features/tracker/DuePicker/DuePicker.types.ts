import type { TrackerDue } from '@shared/tracker'

/** Срок: день и, если нужно, время; null - срока нет (кнопка «добавить»). */
export type DuePickerProps = {
  due: TrackerDue | null
  today: number
  onChange: (due: TrackerDue | null) => void
}
