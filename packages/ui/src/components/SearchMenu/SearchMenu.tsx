import { Search } from 'lucide-react'

import { Menu } from '../Menu/Menu'
import { MenuItem } from '../MenuItem/MenuItem'
import { TextField } from '../TextField/TextField'
import styles from './SearchMenu.module.scss'
import type { SearchMenuProps } from './SearchMenu.types'

/**
 * Меню выбора с поиском - когда вариантов сотни (пояса мира): поле сверху стоит на месте, под ним
 * варианты с отметками, рост у меню один. Живёт внутри Popover и ставится при открытии. Коротким
 * спискам - ChoiceField: искать в них нечего.
 */
export const SearchMenu = ({
  label,
  searchLabel,
  query,
  onQuery,
  options,
  selected,
  multiple = false,
  emptyLabel,
  onPick,
}: SearchMenuProps) => (
  <div className={styles.searchMenu}>
    <Menu
      label={label}
      autoFocus
      header={
        <TextField
          label={searchLabel}
          hideLabel
          icon={Search}
          placeholder={searchLabel}
          value={query}
          data-autofocus
          onChange={onQuery}
        />
      }>
      {options.map((option) => (
        <MenuItem
          key={option.value}
          label={option.label}
          description={option.description}
          selection={multiple ? 'multiple' : 'single'}
          checked={selected.includes(option.value)}
          disabled={option.disabled}
          onSelect={() => onPick(option.value)}
        />
      ))}
      {options.length === 0 && <MenuItem label={emptyLabel} disabled onSelect={() => undefined} />}
    </Menu>
  </div>
)
