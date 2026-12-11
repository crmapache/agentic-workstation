import type { TrackerEditor } from '../tracker.types'

/** Что правится: проект, поток или группа; текущие заголовки - у существующего. */
export type EntityModalProps = {
  editor: Extract<TrackerEditor, { kind: 'project' | 'flow' | 'group' }>
  title: string
  /** Подзаголовок потока и группы или описание проекта. */
  subtitle: string
  /** День группы `YYYY-MM-DD` (ADR 0181); у проекта, потока и группы не за день - null. */
  day: string | null
  /** Создан новый проект: вид делает его открытой вкладкой. */
  onCreated: (id: string) => void
}

/** День группы: null - группа не за день. */
export type GroupDayFieldProps = {
  day: string | null
  onChange: (day: string | null) => void
}
