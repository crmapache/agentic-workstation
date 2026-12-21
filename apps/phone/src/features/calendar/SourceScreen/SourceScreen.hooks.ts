import { useState } from 'react'

import type {
  CalendarOptionsWire,
  CalendarSourceFormWire,
} from '@agentic-workstation/remote-protocol/planning-edit-wire-types'

import { useRouter, navigateFromHere } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import type { SourceForm, SourceKind } from './SourceScreen.types'
import { editOf, formOf, withKind, problemOf } from './SourceScreen.utils'

/**
 * Форма источника календаря (ADR 0259): новый или правка. Сохранили - назад к списку: новый или
 * поменявший календарь IDE сразу читает, и ИИ тоже. Видимость, «в накладках», синк и удаление -
 * сразу, без «Save», как меню источника в окне.
 */
export const useSourceForm = (
  agentId: string,
  source: CalendarSourceFormWire | null,
  options: CalendarOptionsWire,
  sources: readonly CalendarSourceFormWire[],
) => {
  const [form, setForm] = useState<SourceForm>(() => formOf(source, options, sources))
  const back = useRouter((state) => state.back)
  const save = useCommand(agentId, 'calendar.saveSource')
  const patch = useCommand(agentId, 'calendar.patchSource')
  const sync = useCommand(agentId, 'calendar.syncSource')
  const remove = useCommand(agentId, 'calendar.removeSource')
  const problem = problemOf(form, source !== null)

  const update = (change: Partial<SourceForm>) => setForm((current) => ({ ...current, ...change }))

  const handleSave = async () => {
    if (problem) return

    const navigate = navigateFromHere()
    const done = await save
      .mutateAsync({ source: editOf(form, source?.id ?? null) })
      .then(() => true)
      .catch(() => false)

    if (done) navigate({ name: 'calendarSources', agentId }, { replace: true })
  }

  const handleRemove = async () => {
    if (!source) return

    const done = await remove
      .mutateAsync({ sourceId: source.id })
      .then(() => true)
      .catch(() => false)

    if (done) back()
  }

  return {
    form,
    update,
    problem,
    saving: save.isPending,
    pickKind: (kind: SourceKind) => setForm((current) => withKind(current, kind, options)),
    /** Видимость и накладки у сохранённого источника - сразу, как переключатели окна. */
    toggle: (change: { visible?: boolean; inOverlaps?: boolean }) => {
      update(change)

      if (source) patch.mutate({ sourceId: source.id, ...change })
    },
    syncing: sync.isPending || (source !== null && source.phase !== 'idle'),
    handleSync: () => source && sync.mutate({ sourceId: source.id }),
    handleSave,
    handleRemove,
  }
}
