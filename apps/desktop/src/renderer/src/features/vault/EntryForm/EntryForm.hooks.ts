import { useState } from 'react'

import type { SecretsCode, SecretEntryView } from '@shared/secrets'
import { SECRET_LIMITS } from '@shared/secrets'

import { useVaultActions } from '../vault.queries'
import type { EntryPlace } from '../vault.types'
import { invoke } from '../../../lib/ipc'
import { useActiveProject } from '../../../state/workspace.queries'
import type { EntryForm, EntryFormState } from './EntryForm.types'
import { formOf, draftOf, formParts, isSendable, formProblems } from './EntryForm.utils'

/**
 * Форма записи хранилища: правка (entry) или новая (null), у новой - раздел и папка, откуда её
 * начали (place). Набранные секреты живут только здесь, в состоянии окна, и пропадают с ним или
 * с reset. Любая правка снимает прошлый отказ.
 */
export const useEntryForm = (
  entry: SecretEntryView | null,
  isHome: boolean,
  place: EntryPlace | null,
): EntryForm => {
  const project = useActiveProject()
  const actions = useVaultActions()
  const [state, setState] = useState(() => formOf(entry, isHome, place))
  const [error, setError] = useState<SecretsCode | null>(null)
  const parts = formParts(state)
  const problems = formProblems(state)

  const change = (update: (previous: EntryFormState) => EntryFormState) => {
    setState(update)
    setError(null)
  }

  const patch: EntryForm['patch'] = (fields) => change((previous) => ({ ...previous, ...fields }))

  const setSecret: EntryForm['setSecret'] = (key, value) =>
    change((previous) => ({ ...previous, [key]: value }))

  const setField: EntryForm['setField'] = (id, fields) =>
    change((previous) => ({
      ...previous,
      fields: previous.fields.map((field) => (field.id === id ? { ...field, ...fields } : field)),
    }))

  const addField = () =>
    change((previous) =>
      previous.fields.length >= SECRET_LIMITS.fields
        ? previous
        : {
            ...previous,
            fields: [
              ...previous.fields,
              { id: crypto.randomUUID(), name: '', hidden: false, text: '', filled: false },
            ],
          },
    )

  const removeField = (id: string) =>
    change((previous) => ({
      ...previous,
      fields: previous.fields.filter((field) => field.id !== id),
    }))

  const setVar: EntryForm['setVar'] = (id, fields) =>
    change((previous) => ({
      ...previous,
      vars: previous.vars.map((one) => (one.id === id ? { ...one, ...fields } : one)),
    }))

  const addVar = () =>
    change((previous) =>
      previous.vars.length >= SECRET_LIMITS.vars
        ? previous
        : {
            ...previous,
            vars: [
              ...previous.vars,
              { id: crypto.randomUUID(), name: '', text: '', filled: false },
            ],
          },
    )

  const removeVar = (id: string) =>
    change((previous) => ({ ...previous, vars: previous.vars.filter((one) => one.id !== id) }))

  const load: EntryForm['load'] = async (target) => {
    if (!project || !state.id) return null

    try {
      const outcome = await invoke('secrets:reveal', {
        projectId: project.id,
        id: state.id,
        target,
      })

      if (outcome.ok) return outcome.value

      setError(outcome.code)
    } catch (failure) {
      console.warn('[vault] значение для правки не пришло:', failure)
      setError('notFound')
    }

    return null
  }

  const save = async () => {
    if (!isSendable(problems) || actions.isBusy) return false

    const result = await actions.save(draftOf(state))

    if (!result.ok) setError(result.code)

    return result.ok
  }

  const reset = () => {
    setState(formOf(entry, isHome, place))
    setError(null)
  }

  return {
    state,
    parts,
    problems,
    error,
    canSave: isSendable(problems) && !actions.isBusy,
    patch,
    setSecret,
    setField,
    addField,
    removeField,
    setVar,
    addVar,
    removeVar,
    load,
    save,
    reset,
  }
}
