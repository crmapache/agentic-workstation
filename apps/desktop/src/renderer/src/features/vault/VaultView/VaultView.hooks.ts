import { useEffect } from 'react'

import type { SecretsView } from '@shared/secrets'

import { useVaultStore } from '../vault.store'
import { useVaultRevealStore } from '../../../state/vault-reveal.store'

/**
 * Запись, которую попросили открыть (кнопка уведомления «впиши значения», ADR 0260), - окном записи,
 * как только вид её проекта пришёл. Её уже нет (удалили, пока шли) - просьба снимается молча: вид
 * открыт, и человек видит, что записи нет.
 */
export const useRevealedEntry = (view: SecretsView | undefined) => {
  const wanted = useVaultRevealStore((store) => store.wanted)
  const taken = useVaultRevealStore((store) => store.taken)
  const openEntry = useVaultStore((store) => store.openEntry)

  useEffect(() => {
    if (!wanted || !view || view.projectPath !== wanted.projectPath) return

    if (view.entries.some((entry) => entry.id === wanted.id)) openEntry(view.projectPath, wanted.id)

    taken()
  }, [wanted, view, openEntry, taken])
}
