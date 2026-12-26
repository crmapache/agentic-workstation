import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SearchMenu } from '@agentic-workstation/ui/SearchMenu'

import { SEARCH_MENU_SAMPLES } from '../ComponentsView.constants'
import styles from '../ComponentsView.module.scss'
import { Specimen } from '../../Specimen/Specimen'

/** Меню с поиском: набрать «time», отметить два, набрать ерунду - «ничего». */
export const SearchMenuSpecimen = () => {
  const { t } = useTranslation('showcase')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<readonly string[]>(['cst'])
  const options = SEARCH_MENU_SAMPLES.filter((option) =>
    `${option.label} ${option.description}`.toLowerCase().includes(query.trim().toLowerCase()),
  )

  const handlePick = (value: string) =>
    setPicked(picked.includes(value) ? picked.filter((one) => one !== value) : [...picked, value])

  return (
    <Specimen label={t('specimens.searchMenu')} layout="column">
      <div className={styles.menuBox}>
        <SearchMenu
          label={t('samples.menuLabel')}
          searchLabel={t('samples.search')}
          query={query}
          onQuery={setQuery}
          options={options}
          selected={picked}
          multiple
          emptyLabel={t('samples.nothingFound')}
          onPick={handlePick}
        />
      </div>
    </Specimen>
  )
}
