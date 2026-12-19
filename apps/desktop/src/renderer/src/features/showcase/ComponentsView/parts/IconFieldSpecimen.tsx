import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconField } from '@agentic-workstation/ui/IconField'
import { serviceLook, serviceIconIds } from '@agentic-workstation/ui/ServiceIcon.utils'

import { Specimen } from '../../Specimen/Specimen'

/** Образец выбора значка: «подобрать самому», сетка логотипов с поиском, имя под сеткой. */
export const IconFieldSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [picked, setPicked] = useState<string | null>(null)

  return (
    <Specimen label={t('specimens.iconField')} layout="column">
      <IconField
        label={t('samples.iconLabel')}
        value={picked}
        auto={{
          label: t('samples.iconAuto'),
          description: t('samples.iconAutoHint'),
          icon: KeyRound,
          tone: 'accent',
        }}
        groups={[
          {
            title: t('samples.iconGroup'),
            options: serviceIconIds().flatMap((id) => {
              const look = serviceLook(id)

              return look ? [{ value: id, label: id, ...look }] : []
            }),
          },
        ]}
        searchLabel={t('samples.iconSearch')}
        emptyLabel={t('samples.listBoxEmpty')}
        onPick={setPicked}
      />
    </Specimen>
  )
}
