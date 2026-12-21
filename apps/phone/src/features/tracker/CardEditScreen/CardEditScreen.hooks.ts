import { useState } from 'react'

import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import type { RouteOf } from '../../../lib/route.types'
import { useRouter, navigateFromHere } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import type { CardForm } from './CardEditScreen.types'
import { formOf, canSave, ALL_EXACT, changedFields } from './CardEditScreen.utils'

export type CardEditRoute = RouteOf<'cardNew'> | RouteOf<'cardEdit'>

/**
 * Форма карточки (ADR 0259): новая в колонке или правка. Уходит одной правкой окна (tracker.apply)
 * только тронутое; новая открывается своим экраном вместо формы, правка возвращает к карточке.
 */
export const useCardForm = (route: CardEditRoute, card: TrackerCardWire | null) => {
  const { agentId, projectKey } = route
  const [form, setForm] = useState<CardForm>(() => formOf(card))
  const back = useRouter((state) => state.back)
  const apply = useCommand(agentId, 'tracker.apply')
  const exact = card?.exact ?? ALL_EXACT
  const fields = changedFields(form, card, exact)
  const isNew = route.name === 'cardNew'

  const update = (patch: Partial<CardForm>) => setForm((current) => ({ ...current, ...patch }))

  const handleSave = async () => {
    if (!canSave(form, fields, isNew)) return

    const navigate = navigateFromHere()
    const op =
      route.name === 'cardNew'
        ? {
            kind: 'card.create' as const,
            groupId: route.groupId,
            fields: { ...fields, title: form.title.trim() },
          }
        : { kind: 'card.update' as const, cardId: route.cardId, fields }
    const data = await apply.mutateAsync({ projectKey, op }).catch(() => null)

    if (!data) return
    if (isNew && data.created) {
      navigate({ name: 'card', agentId, projectKey, cardId: data.created }, { replace: true })
    } else back()
  }

  return {
    form,
    update,
    exact,
    isNew,
    saving: apply.isPending,
    canSave: canSave(form, fields, isNew) && !apply.isPending,
    handleSave,
  }
}
