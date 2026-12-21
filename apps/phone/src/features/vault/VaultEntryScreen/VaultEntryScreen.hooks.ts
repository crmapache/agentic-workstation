import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { RouteOf } from '../../../lib/route.types'
import { useCommand } from '../../../state/commands.hooks'
import { useVault } from '../../../state/desk-data.queries'
import { useToastStore } from '../../../state/toast.store'
import type { VaultForm } from './VaultEntryScreen.types'
import { formOf, fillArgs } from './VaultEntryScreen.utils'

/**
 * Запись и форма значений. Набранное живёт только здесь: после «сохранено» поля пустеют, а в кэш
 * запроса значение не попадает никогда. Пока человек ничего не набрал, логин и открытые поля -
 * свежие из IDE (запись поменяли где-то ещё - видно сразу); начал набирать - форма его.
 */
export const useVaultEntryScreen = (route: RouteOf<'vaultEntry'>) => {
  const { agentId, projectKey, entryId } = route
  const vault = useVault(agentId, projectKey)
  const entry = vault.data?.entries.find((one) => one.id === entryId)
  const fill = useCommand(agentId, 'vault.fill')
  const show = useToastStore((state) => state.show)
  const { t } = useTranslation()
  const [form, setForm] = useState<VaultForm | null>(null)
  const current = form ?? (entry ? formOf(entry) : null)

  const update = (patch: Partial<VaultForm>) => {
    if (current) setForm({ ...current, ...patch })
  }

  const args = entry && current ? fillArgs(projectKey, entry, current) : null

  const handleSave = () => {
    if (!args) return

    fill.mutate(args, {
      onSuccess: () => {
        setForm(null)
        show(t('vault.saved'), entry?.title, 'neutral')
      },
    })
  }

  return { vault, entry, form: current, update, canSave: !!args && !fill.isPending, handleSave }
}
