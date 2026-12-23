import { useTranslation } from 'react-i18next'

import { useTileDrag } from '../ArtifactsView.hooks'
import styles from '../ArtifactsView.module.scss'
import type { ShelfProps } from '../ArtifactsView.types'
import { ShelfTile } from './ShelfTile'
import { TileGhost } from './TileGhost'
import { WritingTile } from './WritingTile'

/** Полка: сверху то, что ИИ пишет прямо сейчас, дальше страницы по дням последней правки. */
export const Shelf = ({ days, writings }: ShelfProps) => {
  const { t } = useTranslation()
  const { grab, press } = useTileDrag()

  return (
    <>
      {writings.length > 0 && (
        <section className={styles.day}>
          <h2 className={styles.dayName}>{t('artifacts.writing.title')}</h2>
          <div className={styles.grid}>
            {writings.map((writing) => (
              <WritingTile key={writing.id} writing={writing} />
            ))}
          </div>
        </section>
      )}
      {days.map(({ day, label, cards }) => (
        <section key={day} className={styles.day}>
          <h2 className={styles.dayName}>{label}</h2>
          <div className={styles.grid}>
            {cards.map((card) => (
              <ShelfTile key={card.id} card={card} onPress={press} />
            ))}
          </div>
        </section>
      ))}
      {grab && <TileGhost grab={grab} />}
    </>
  )
}
