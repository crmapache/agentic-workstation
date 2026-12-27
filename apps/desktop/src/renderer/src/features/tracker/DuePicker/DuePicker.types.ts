import type { TrackerDue } from '@shared/tracker'

/** Срок: день и, если нужно, время; null - срока нет (кнопка «добавить»). */
export type DuePickerProps = {
  due: TrackerDue | null
  today: number
  /** Подпись кнопки, пока срока нет: у подзадачи это её день, а не срок (ADR 0296). */
  addLabel?: string | undefined
  onChange: (due: TrackerDue | null) => void
}
