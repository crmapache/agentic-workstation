import { useTranslation } from 'react-i18next'

import { ClosableTab } from '@amazing-ide/ui/ClosableTab'

import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Полоса разговоров (ClosableTab width="grow"): группа с выбранной головой и форком со
 * ступенью отступа, длинное имя, обрезанное посередине, и вкладки, позвавшие человека
 * цветом повода - успех, внимание, ошибка; последняя - вкладка панели (tone="panel").
 */
export const TabStripSpecimen = () => {
  const { t } = useTranslation('showcase')
  const noop = () => undefined

  return (
    <Specimen label={t('specimens.tabStrip')} wide layout="column">
      <div role="tablist" aria-label={t('specimens.tabStrip')} className={styles.tabStripWrap}>
        <ClosableTab
          width="grow"
          tone={2}
          active
          label={t('samples.chatTitle')}
          hint={t('samples.chatTitle')}
          closeLabel={t('samples.close')}
          onActivate={noop}
          onClose={noop}
        />
        <ClosableTab
          width="grow"
          tone={2}
          indent={1}
          call="success"
          active={false}
          label={t('samples.chatFork')}
          hint={t('samples.chatFork')}
          closeLabel={t('samples.close')}
          onActivate={noop}
          onClose={noop}
        />
        <ClosableTab
          width="grow"
          tone={4}
          groupStart
          active={false}
          label={t('samples.chatLong')}
          hint={t('samples.chatLong')}
          closeLabel={t('samples.close')}
          onActivate={noop}
          onClose={noop}
        />
        <ClosableTab
          width="grow"
          tone={0}
          groupStart
          call="attention"
          active={false}
          label={t('samples.chatCalling')}
          hint={t('samples.chatCalling')}
          closeLabel={t('samples.close')}
          onActivate={noop}
          onClose={noop}
        />
        <ClosableTab
          width="grow"
          tone={5}
          groupStart
          call="danger"
          calm
          active={false}
          label={t('samples.otherItem')}
          hint={t('samples.otherItem')}
          closeLabel={t('samples.close')}
          onActivate={noop}
          onClose={noop}
        />
        <ClosableTab
          width="grow"
          tone="panel"
          groupStart
          active={false}
          label={t('samples.panelTab')}
          hint={t('samples.panelTab')}
          closeLabel={t('samples.close')}
          onActivate={noop}
          onClose={noop}
        />
      </div>
    </Specimen>
  )
}
