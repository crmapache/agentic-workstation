import { useRef, useState, useEffect } from 'react'
import { Search } from 'lucide-react'

import { AUTO_INDEX, ICON_COLUMNS } from '../IconField.constants'
import styles from '../IconField.module.scss'
import type { IconGridProps } from '../IconField.types'
import { iconRows, filterIcons, gridNextIndex } from '../IconField.utils'
import { letterCase } from '../../Badge/Badge.utils'
import { IconPlaque } from '../../IconPlaque/IconPlaque'
import { ListBox } from '../../ListBox/ListBox'
import { useListBox } from '../../ListBox/ListBox.hooks'
import { ListBoxOption } from '../../ListBoxOption/ListBoxOption'
import { MenuSection } from '../../MenuSection/MenuSection'
import { TextField } from '../../TextField/TextField'
import { IconCell } from './IconCell'

/**
 * Поиск и сетка значков. Фокус - в поле: печатать и ходить стрелками можно не отрываясь. Имя
 * значка под выделением - строкой под сеткой: подписи у каждой ячейки оставили бы от сетки
 * список, а подсказка у каждой мелькала бы под мышью. Во время поиска строки «подобрать самому»
 * нет - ищут значок, и Enter должен брать первый найденный.
 */
export const IconGrid = ({
  label,
  value,
  auto,
  groups,
  searchLabel,
  emptyLabel,
  onPick,
}: IconGridProps) => {
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const found = filterIcons(groups, query)
  const options = found.flatMap((group) => group.options)
  const leading = query.trim() === '' ? 1 : 0
  const count = leading + options.length
  const rows = iconRows(
    found.map((group) => group.options.length),
    ICON_COLUMNS,
    leading,
  )
  const list = useListBox(count, query, gridNextIndex(rows))
  const active = options[list.activeIndex - leading]
  const caption = active?.label ?? (count > 0 ? auto.label : emptyLabel)

  useEffect(() => searchRef.current?.focus(), [])

  const handleSelect = (index: number) => {
    if (leading && index === AUTO_INDEX) onPick(null)
    else if (options[index - leading]) onPick(options[index - leading]?.value ?? null)
  }

  return (
    <div className={styles.panel}>
      <TextField
        {...list.comboboxProps}
        ref={searchRef}
        label={searchLabel}
        hideLabel
        icon={Search}
        placeholder={searchLabel}
        value={query}
        onChange={setQuery}
        onKeyDown={(event) => list.handleKeyDown(event, handleSelect)}
      />
      {count > 0 && (
        <ListBox {...list.listBoxProps} label={label}>
          {leading > 0 && (
            <ListBoxOption
              id={list.optionId(AUTO_INDEX)}
              leading={<IconPlaque icon={auto.icon} tone={auto.tone} />}
              label={auto.label}
              description={auto.description}
              active={list.activeIndex === AUTO_INDEX}
              onSelect={() => onPick(null)}
              onActivate={() => list.setActiveIndex(AUTO_INDEX)}
            />
          )}
          {found.map((group, groupIndex) => {
            const start =
              leading +
              found.slice(0, groupIndex).reduce((sum, { options }) => sum + options.length, 0)

            return (
              <MenuSection key={group.title} title={group.title}>
                <div className={styles.cells}>
                  {group.options.map((option, optionIndex) => {
                    const index = start + optionIndex

                    return (
                      <IconCell
                        key={option.value}
                        id={list.optionId(index)}
                        option={option}
                        active={index === list.activeIndex}
                        chosen={option.value === value}
                        onSelect={() => onPick(option.value)}
                        onActivate={() => list.setActiveIndex(index)}
                      />
                    )
                  })}
                </div>
              </MenuSection>
            )
          })}
        </ListBox>
      )}
      <div className={styles.caption}>
        <span className={styles.captionText} data-case={letterCase(caption)}>
          {caption}
        </span>
      </div>
    </div>
  )
}
