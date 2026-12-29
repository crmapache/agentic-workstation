import { useTranslation } from 'react-i18next'

import { Fold } from '@agentic-workstation/ui/Fold'

import { PathText } from '../PathText/PathText'
import styles from './AskText.module.scss'

/**
 * Что просят разрешить - вызов моноширинно, как есть (ADR 0307): длинный свёрнут до первых строк и
 * раскрывается здесь же целиком. Один вид у вопроса хода, вопроса прогона и уведомления. lines -
 * сколько строк видно: на своём экране уведомления места больше, чем в карточке над полем. Новый
 * вызов встаёт свёрнутым, даже если прежний был раскрыт.
 */
export const AskText = ({ text, lines = 6 }: { text: string; lines?: 6 | 12 }) => {
  const { t } = useTranslation()

  return (
    <div className={styles.box}>
      <Fold
        key={text}
        size="touch"
        lines={lines}
        showLabel={t('common.showMore')}
        hideLabel={t('common.showLess')}>
        <pre className={styles.text}>
          <PathText text={text} />
        </pre>
      </Fold>
    </div>
  )
}
