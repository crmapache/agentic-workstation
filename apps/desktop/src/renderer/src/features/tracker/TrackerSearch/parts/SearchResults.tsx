import { useTranslation } from 'react-i18next'

import { ListBox } from '@agentic-workstation/ui/ListBox'

import styles from '../TrackerSearch.module.scss'
import type { SearchResultsProps } from '../TrackerSearch.types'
import { SearchHit } from './SearchHit'

/** Список найденного под полем и строка под ним: ничего нет или показаны не все. */
export const SearchResults = ({ search, list, onPick }: SearchResultsProps) => {
  const { t } = useTranslation()
  const { found, total, words } = search

  return (
    <div className={styles.results}>
      {found.length > 0 && (
        <ListBox {...list.listBoxProps} label={t('tracker.search.results')}>
          {found.map((one, index) => (
            <SearchHit
              key={one.card.id}
              id={list.optionId(index)}
              found={one}
              words={words}
              active={index === list.activeIndex}
              onSelect={() => onPick(index)}
              onActivate={() => list.setActiveIndex(index)}
            />
          ))}
        </ListBox>
      )}
      {total === 0 && <div className={styles.status}>{t('tracker.search.empty')}</div>}
      {total > found.length && found.length > 0 && (
        <div className={styles.status}>
          {t('tracker.search.more', { count: found.length, total })}
        </div>
      )}
    </div>
  )
}
