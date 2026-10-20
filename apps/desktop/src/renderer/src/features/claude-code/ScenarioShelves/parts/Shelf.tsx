import { useId } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { SHELF_WORDS } from '../ScenarioShelves.constants'
import styles from '../ScenarioShelves.module.scss'
import type { ShelfProps } from '../ScenarioShelves.types'
import { shelfEntries } from '../../scenarios-shelves.utils'
import { EmptyShelf } from './EmptyShelf'
import { ShelfRow } from './ShelfRow'
import { ShelfSlot } from './ShelfSlot'

/**
 * Одна полка: заголовок с рельсой её краски, строки по порядку и место под несомую строку.
 * Несомая строка остаётся на своём месте спрятанной - в том же списке и с тем же ключом: узел,
 * за который держится жест, React не пересоздаёт. Пустая полка ростом со строку, а во время
 * переноса - рамка ровно роста несомой: граница полок не должна ехать под рукой.
 */
export const Shelf = ({ scope, keys, byKey, carried, slot, kit }: ShelfProps) => {
  const { t } = useTranslation()
  const headingId = useId()
  const words = SHELF_WORDS[scope]
  const rail = scope === 'project' ? styles.railProject : styles.railUser
  const entries = shelfEntries(keys, carried?.key ?? null, slot)
  const isEmpty = entries.every((entry) => entry.kind === 'row' && entry.hidden)

  return (
    <section className={styles.shelf} aria-labelledby={headingId}>
      <div className={styles.heading} data-shelf-heading={scope}>
        <span className={clsx(styles.headingRail, rail)} aria-hidden />
        <span id={headingId} className={styles.headingLabel}>
          {t(words.label)}
        </span>
        <span className={styles.headingNote}>{t(words.note)}</span>
        <span className={styles.headingLine} aria-hidden />
      </div>
      <div className={styles.rows}>
        {isEmpty && !carried && <EmptyShelf scope={scope} onCreate={kit.actions.create} />}
        {isEmpty && carried && <ShelfSlot height={carried.height} />}
        {entries.map((entry) => {
          if (entry.kind === 'slot')
            return <ShelfSlot key="slot" height={carried?.height ?? 0} rail={rail} />

          const scenario = byKey.get(entry.key)

          return (
            scenario && (
              <ShelfRow
                key={entry.key}
                scenario={scenario}
                rowKey={entry.key}
                shelf={scope}
                hidden={entry.hidden}
                kit={kit}
              />
            )
          )
        })}
      </div>
    </section>
  )
}
