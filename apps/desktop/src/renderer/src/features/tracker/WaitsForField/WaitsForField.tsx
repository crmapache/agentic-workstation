import type { KeyboardEvent } from 'react'
import { useId, useState } from 'react'
import { clsx } from 'clsx'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-link'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { ListBox } from '@agentic-workstation/ui/ListBox'
import { useListBox } from '@agentic-workstation/ui/ListBox.hooks'
import { ListBoxOption } from '@agentic-workstation/ui/ListBoxOption'

import { CardNumber } from '../CardNumber/CardNumber'
import { WAITS_FOR_LIMIT } from './WaitsForField.constants'
import styles from './WaitsForField.module.scss'
import type { WaitsForFieldProps } from './WaitsForField.types'
import { matchOf, boardSpots, chosenRefs, candidatesOf } from './WaitsForField.utils'

/**
 * Кого карточка ждёт (ADR 0230): выбранные - чипами с номером и крестиком, за ними поле поиска по
 * номеру или словам заголовка. Варианты - любые карточки доски, кроме самой и тех, кто ждёт её
 * (круг ожидания), под полем, пока в нём фокус или текст. Enter берёт выделенный, Backspace в
 * пустом поле снимает последний чип.
 */
export const WaitsForField = ({ value, board, card, onChange }: WaitsForFieldProps) => {
  const { t } = useTranslation()
  const inputId = useId()
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const spots = boardSpots(board)
  const chosen = chosenRefs(value, spots, card?.blockers ?? [])
  const found =
    isOpen || query ? candidatesOf(spots, card?.id ?? null, value, query, WAITS_FOR_LIMIT) : []
  const list = useListBox(found.length, query)

  const handlePick = (index: number) => {
    const spot = found[index]

    if (!spot) return

    onChange([...value, spot.card.id])
    setQuery('')
  }
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (list.handleKeyDown(event, handlePick)) return
    if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
    }
    if (event.key === 'Backspace' && !query && value.length > 0) onChange(value.slice(0, -1))
  }

  return (
    <div className={styles.field}>
      <label className={styles.caption} htmlFor={inputId}>
        {t('tracker.cardModal.waitsFor')}
      </label>
      <div className={styles.box}>
        {chosen.map((one) => (
          <span key={one.id} className={styles.chip}>
            <span
              className={clsx(styles.chipText, one.done && styles.chipDone)}
              data-case={letterCase(numberedTitle(one))}>
              <CardNumber number={one.number} size="xs" />
              {one.title}
            </span>
            <IconButton
              icon={X}
              size="xs"
              variant="tinted"
              label={t('tracker.cardModal.removeWait', { card: numberedTitle(one) })}
              onClick={() => onChange(value.filter((id) => id !== one.id))}
            />
          </span>
        ))}
        <input
          {...list.comboboxProps}
          id={inputId}
          className={styles.input}
          placeholder={t('tracker.cardModal.waitsForPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={handleKeyDown}
        />
      </div>
      {found.length > 0 && (
        <div className={styles.found}>
          <ListBox {...list.listBoxProps} label={t('tracker.cardModal.waitsFor')}>
            {found.map(({ card: one, group }, index) => (
              <ListBoxOption
                key={one.id}
                id={list.optionId(index)}
                label={numberedTitle(one)}
                highlight={matchOf(numberedTitle(one), query)}
                description={
                  one.done ? `${group.title} · ${t('tracker.cardModal.status.done')}` : group.title
                }
                active={index === list.activeIndex}
                onSelect={() => handlePick(index)}
                onActivate={() => list.setActiveIndex(index)}
              />
            ))}
          </ListBox>
        </div>
      )}
      {query && found.length === 0 && (
        <span className={styles.note}>{t('tracker.cardModal.waitsForEmpty')}</span>
      )}
      <span className={styles.note}>{t('tracker.cardModal.waitsForHint')}</span>
    </div>
  )
}
