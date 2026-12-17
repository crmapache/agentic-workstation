import { Archive, Ellipsis, CloudCheck, SquareKanban } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Размер кнопки-иконки - по месту (ADR 0227): в шапке вида всё md, ростом с ряд, и «?» тоже - её
 * рисует сама шапка; на листе (шапка карточки, «⋯» плитки и строки) - sm. xs - только знак внутри
 * плотной плашки.
 */
export const ButtonPlacesSpecimen = () => {
  const { t } = useTranslation('showcase')

  return (
    <Specimen label={t('specimens.buttonPlaces')} wide layout="column">
      <div className={styles.pageBox}>
        <PageHeader
          icon={SquareKanban}
          title={t('samples.placesTitle')}
          help={{
            label: t('samples.help'),
            title: t('samples.placesTitle'),
            text: t('samples.placesHelp'),
            closeLabel: t('samples.close'),
          }}
          actions={
            <>
              <IconButton icon={Archive} label={t('samples.placesArchive')} />
              <IconButton icon={CloudCheck} label={t('samples.placesCloud')} />
            </>
          }
        />
        <div className={styles.pageBody}>
          <Card
            title={t('samples.placesCard')}
            actions={<IconButton icon={Ellipsis} size="sm" label={t('samples.more')} />}
            help={
              <HelpButton
                label={t('samples.help')}
                title={t('samples.placesCard')}
                text={t('samples.placesCardHelp')}
                closeLabel={t('samples.close')}
              />
            }>
            <p className={styles.sampleText}>{t('samples.placesCardBody')}</p>
          </Card>
        </div>
      </div>
    </Specimen>
  )
}
