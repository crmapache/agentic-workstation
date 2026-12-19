import { useTranslation } from 'react-i18next'

import { IconPlaque } from '@agentic-workstation/ui/IconPlaque'
import { serviceLook, serviceIconIds } from '@agentic-workstation/ui/ServiceIcon.utils'

import { Specimen } from '../../Specimen/Specimen'

/**
 * Весь набор логотипов сервисов в плашках их тонов: рядом видно, если один крупнее, гуще или
 * съехал с середины (ADR 0254).
 */
export const ServiceIconsSpecimen = () => {
  const { t } = useTranslation('showcase')

  return (
    <Specimen wide label={t('specimens.serviceIcons')}>
      {serviceIconIds().map((id) => {
        const look = serviceLook(id)

        return look && <IconPlaque key={id} icon={look.icon} tone={look.tone} />
      })}
    </Specimen>
  )
}
