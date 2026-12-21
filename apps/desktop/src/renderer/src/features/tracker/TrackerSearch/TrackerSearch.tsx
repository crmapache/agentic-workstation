import type { KeyboardEvent } from 'react'
import { useRef, useState, useEffect } from 'react'
import { X, Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Kbd } from '@agentic-workstation/ui/Kbd'
import { useListBox } from '@agentic-workstation/ui/ListBox.hooks'
import { Popover } from '@agentic-workstation/ui/Popover'
import { useFieldPopover } from '@agentic-workstation/ui/Popover.hooks'
import { TextField } from '@agentic-workstation/ui/TextField'

import { useTrackerStore } from '../tracker.store'
import { shortcutKeys } from '../../../lib/keys'
import { useFindKey, useCardSearch } from './TrackerSearch.hooks'
import styles from './TrackerSearch.module.scss'
import type { FoundCard, TrackerSearchProps } from './TrackerSearch.types'
import { SearchResults } from './parts/SearchResults'

/**
 * Поиск по доске (ADR 0264) у правого края ряда вкладок: номер или слова, список под полем - по всем
 * вкладкам доски. Выбор открывает карточку, а доска за ней встаёт к её месту; запрос остаётся в
 * поле, и стрелка вниз возвращает список к следующей находке. Esc стирает запрос, а из пустого поля
 * уводит.
 */
export const TrackerSearch = ({ project, board }: TrackerSearchProps) => {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const pendingEnter = useRef(false)
  const showCard = useTrackerStore((state) => state.showCard)
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const search = useCardSearch(project, board, query)
  const isShown = isOpen && search !== null
  const popover = useFieldPopover(isShown, box)
  const list = useListBox(isShown ? search.found.length : 0, search?.query ?? '')

  const pick = (found: FoundCard | undefined) => {
    if (!found) return

    setIsOpen(false)
    showCard(project.rootPath, found.trackerProjectId, found.card.id)
  }

  useFindKey(input, () => {
    input.current?.focus()
    input.current?.select()
    setIsOpen(true)
  })

  // Enter нажали раньше, чем пришёл ответ на последнюю букву («412» и сразу Enter): выбрать первую
  // из свежего списка, а не из прежнего.
  useEffect(() => {
    if (!pendingEnter.current || !search || search.isStale) return

    pendingEnter.current = false
    pick(search.found[0])
  })

  const handleChange = (value: string) => {
    pendingEnter.current = false
    setQuery(value)
    setIsOpen(true)
  }
  const handleClear = () => {
    handleChange('')
    input.current?.focus()
  }
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()

      if (query) handleChange('')
      else input.current?.blur()

      return
    }

    if (event.key === 'Enter' && query.trim() && (!search || search.isStale)) {
      if (event.nativeEvent.isComposing) return

      event.preventDefault()
      pendingEnter.current = true

      return
    }

    if (isShown) list.handleKeyDown(event, (index) => pick(search.found[index]))
    else if (event.key === 'ArrowDown' || event.key === 'Enter') setIsOpen(true)
  }

  return (
    <div ref={box} className={styles.search}>
      <TextField
        {...list.comboboxProps}
        ref={input}
        label={t('tracker.search.label')}
        hideLabel
        icon={Search}
        placeholder={t('tracker.search.label')}
        value={query}
        trailing={
          query ? (
            <IconButton
              icon={X}
              size="sm"
              label={t('tracker.search.clear')}
              onClick={handleClear}
            />
          ) : (
            <Kbd keys={shortcutKeys(['⌘', 'F'])} />
          )
        }
        onChange={handleChange}
        onClick={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={handleKeyDown}
      />
      <Popover {...popover} dismiss="manual" placement="anchorEnd" width="xl">
        {isShown && (
          <SearchResults
            search={search}
            list={list}
            onPick={(index) => pick(search.found[index])}
          />
        )}
      </Popover>
    </div>
  )
}
