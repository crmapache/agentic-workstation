import type { TrackerDue } from '@shared/tracker'

import type { DueFieldsProps } from '../CardModal.types'
import { DuePicker } from '../../DuePicker/DuePicker'

/** Срок карточки в форме: без срока повторять нечего - снятый срок снимает и повтор, как у главного процесса. */
export const DueFields = ({ form, today }: DueFieldsProps) => {
  const handleChange = (due: TrackerDue | null) => {
    form.set('due', due)
    if (!due) form.set('repeat', null)
  }

  return <DuePicker due={form.due} today={today} onChange={handleChange} />
}
