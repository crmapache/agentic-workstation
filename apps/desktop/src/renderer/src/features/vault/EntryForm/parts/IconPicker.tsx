import { useTranslation } from 'react-i18next'

import { GENERAL_ICONS, SERVICE_GROUPS } from '@shared/secret-icons'
import { SERVICE_CATALOG } from '@shared/service-catalog.generated'

import { IconField } from '@agentic-workstation/ui/IconField'
import type { IconOption } from '@agentic-workstation/ui/IconField.types'
import { serviceLook } from '@agentic-workstation/ui/ServiceIcon.utils'

import type { EntryFormPartProps } from '../EntryForm.types'
import { formIconOwner } from '../EntryForm.utils'
import { GENERAL_LOOKS } from '../../vault-icons.constants'
import { autoLook } from '../../vault.utils'

/**
 * Значок записи: подобранный сам (по имени и сайту, меняется, пока их набирают) или выбранный из
 * логотипов сервисов по группам и общих значков.
 */
export const IconPicker = ({ form }: EntryFormPartProps) => {
  const { t } = useTranslation()
  const auto = autoLook(formIconOwner(form.state))
  const services = SERVICE_GROUPS.map((group) => ({
    title: t(`vault.iconGroups.${group}`),
    options: SERVICE_CATALOG.filter((service) => service.group === group).flatMap(
      ({ id, name, words }): IconOption[] => {
        const look = serviceLook(id)

        return look ? [{ value: id, label: name, keywords: words, ...look }] : []
      },
    ),
  }))
  const general = {
    title: t('vault.iconGroups.general'),
    options: GENERAL_ICONS.map((id) => ({
      value: id,
      label: t(`vault.icons.${id}`),
      ...GENERAL_LOOKS[id],
    })),
  }

  return (
    <IconField
      label={t('vault.form.icon')}
      value={form.state.icon}
      auto={{
        label: t('vault.form.iconAuto'),
        description: t('vault.form.iconAutoHint'),
        ...auto,
      }}
      groups={[...services, general]}
      searchLabel={t('vault.form.iconSearch')}
      emptyLabel={t('vault.noMatches')}
      onPick={(icon) => form.patch({ icon })}
    />
  )
}
