import { useTranslation } from 'react-i18next'

import { ProgressBar } from '@amazing-ide/ui/ProgressBar'

import styles from '../ScenarioOverlay.module.scss'
import type { DraftWaitProps } from '../ScenarioOverlay.types'
import { TICK_MS } from '../../claude.constants'
import { useNow } from '../../clock.hooks'
import { waitClock } from '../../scenarios-forms.utils'

/**
 * Модель пишет сценарий: полоса без доли под полем и мерцающие слова с часами ожидания. Это
 * единственное место хаба, где нажатие отвечает не сразу, а через минуты, и серая строка была бы
 * неотличима от «ничего не произошло». Часы - рядом со словами: без них десятая секунда и
 * девяностая читаются одинаково.
 */
export const DraftWait = ({ since }: DraftWaitProps) => {
  const { t } = useTranslation()
  const now = useNow(true, TICK_MS)

  return (
    <div className={styles.wait}>
      <ProgressBar label={t('claudeCode.scenarios.forms.new.writingLabel')} />
      <span className={styles.waitLine}>
        <span className={styles.writing}>{t('claudeCode.scenarios.forms.new.writing')}</span>
        <span className={styles.elapsed}>{waitClock(now - since)}</span>
      </span>
    </div>
  )
}
