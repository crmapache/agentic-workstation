import type { TrackerEditor } from '../tracker.types'

/** Тексты того, что правит окно; done - колонка сделанного (у листа - null). */
export type EntityTexts = { title: string; subtitle: string; done: boolean | null }

/** Окно листа или колонки. Новые заводят на доске: лист - вкладкой, колонку - полем в конце. */
export type EntityModalProps = {
  editor: Extract<TrackerEditor, { kind: 'list' | 'group' }>
  opened: EntityTexts
}
