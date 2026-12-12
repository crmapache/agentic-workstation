import type { TFunction } from 'i18next'

import type { HarnessItem, HarnessNote } from '@shared/harness'
import type { ProviderInfo } from '@shared/providers'

import { tokensLabel, triggerLabel } from '../harness.utils'
import type { ItemFact } from './ItemModal.types'

/** Замечание словами окна. */
export const noteText = (note: HarnessNote, t: TFunction): string => {
  switch (note.type) {
    case 'missing-file':
      return t('harness.notes.missing-file', { path: note.path })
    case 'ignored':
      return t('harness.notes.ignored', { field: note.field })
    case 'over-limit':
      return t('harness.notes.over-limit', { limit: note.limit })
    case 'no-description':
    case 'no-match':
      return t(`harness.notes.${note.type}`)
  }
}

/** Почему не работает в IDE - словами окна; перекрытый называет уровень, который главнее. */
export const inactiveText = (item: HarnessItem, t: TFunction): string | null => {
  const { inactive } = item

  if (!inactive) return null
  if (inactive.reason === 'shadowed') {
    return t('harness.inactive.shadowed.long', { level: t(`harness.levels.${inactive.by}`) })
  }

  return t(`harness.inactive.${inactive.reason}.long`)
}

const labelOf = (providers: readonly ProviderInfo[], id: string) =>
  providers.find((provider) => provider.id === id)?.label ?? id

/** Сведения окна элемента по порядку: что, где, когда, сколько весит, кто ещё читает, файл. */
export const factsOf = (
  item: HarnessItem,
  providers: readonly ProviderInfo[],
  t: TFunction,
): ItemFact[] => {
  const facts: (ItemFact | null)[] = [
    { key: 'kind', label: t('harness.modal.kind'), value: t(`harness.kind.${item.kind}`) },
    {
      key: 'level',
      label: t('harness.modal.level'),
      value: [t(`harness.levels.${item.level}`), item.group].filter(Boolean).join(' · '),
    },
    { key: 'when', label: t('harness.modal.when'), value: triggerLabel(item.trigger, t) },
    {
      key: 'weight',
      label: t('harness.modal.weight'),
      value:
        item.startTokens > 0
          ? t('harness.modal.weightValue', { tokens: tokensLabel(item.startTokens) })
          : t('harness.modal.onDemand'),
    },
    item.sharedWith.length
      ? {
          key: 'shared',
          label: t('harness.modal.shared'),
          value: item.sharedWith.map((id) => labelOf(providers, id)).join(', '),
        }
      : null,
    item.file
      ? {
          key: 'file',
          label: t('harness.modal.file'),
          value: item.line && item.line > 1 ? `${item.file}:${item.line}` : item.file,
          code: true,
        }
      : null,
  ]

  return facts.filter((fact): fact is ItemFact => fact !== null)
}

/** Команда, которой элемент зовут в чате, без «/»: чип команды поля ввода. Нет - null. */
export const chatCommandOf = (item: HarnessItem): string | null =>
  item.trigger.type === 'invoke' && item.trigger.command?.startsWith('/') && !item.inactive
    ? item.trigger.command.slice(1)
    : null
