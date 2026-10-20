import { useTranslation } from 'react-i18next'

import styles from '../StatisticsView.module.scss'
import type { PosterPartsViewProps } from '../StatisticsView.types'
import { POSTER_MARK, POSTER_HEADING } from '../../stats.constants'
import { useAppInfo } from '../../../../state/app-info.queries'

/**
 * Шапка и подпись картинки статистики: на экране спрятаны, в картинку идут их копии. У
 * целого экрана снизу марка - чья это статистика и за какой день; у одной ачивки сверху ещё
 * фраза от первого лица: карточка в чате сама о себе не скажет, чья она.
 */
export const PosterPartsView = ({ today }: PosterPartsViewProps) => {
  const { t } = useTranslation()
  const { data: info } = useAppInfo()

  return (
    <>
      <div className={styles.posterHeading} hidden {...{ [POSTER_HEADING]: '' }}>
        <span className={styles.posterMarkName}>{t('claudeCode.stats.share.mark')}</span>
        <span className={styles.posterSay}>{t('claudeCode.stats.share.heading')}</span>
      </div>
      <div className={styles.posterMark} hidden {...{ [POSTER_MARK]: '' }}>
        <span className={styles.posterLine}>
          <span className={styles.posterMarkName}>{t('claudeCode.stats.share.mark')}</span>
          {info && <span>{info.version}</span>}
          <span className={styles.posterSpace} />
          <span>{today}</span>
        </span>
      </div>
    </>
  )
}
