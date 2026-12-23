import { useTranslation } from 'react-i18next'

import styles from '../SendModal.module.scss'
import type { CardListProps } from '../SendModal.types'
import { CardRow } from './CardRow'

/**
 * Что уйдёт в очередь: карточки по порядку, у каждой - её сценарий или «Skipped» у карточки без
 * сценария; под ними бледно - ждущие то, что очередь не сделает раньше них (ADR 0230), с тем, кого
 * они ждут. Запускать нечего - почему: нет карточек со сценарием или все они ждут.
 */
export const CardList = ({ sending, cards, waiting, title }: CardListProps) => {
  const { t } = useTranslation()
  const held = waiting.filter((card) => card.scenario).length

  return (
    <div className={styles.list}>
      <span className={styles.caption}>
        {sending.kind === 'group' ? t('tracker.send.group', { title }) : t('tracker.send.card')}
      </span>
      {!cards.some((card) => card.scenario) && (
        <p className={styles.note}>
          {held > 0 ? t('tracker.send.held', { count: held }) : t('tracker.send.none')}
        </p>
      )}
      {(cards.some((card) => card.scenario) || waiting.length > 0) && (
        <ol className={styles.items}>
          {cards.some((card) => card.scenario) &&
            cards.map((card, index) => <CardRow key={card.id} card={card} index={index} />)}
          {waiting.map((card) => (
            <CardRow key={card.id} card={card} index={null} />
          ))}
        </ol>
      )}
      {sending.kind === 'group' && <p className={styles.note}>{t('tracker.send.skipped')}</p>}
    </div>
  )
}
