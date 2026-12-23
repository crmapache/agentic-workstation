import type { MouseEvent, KeyboardEvent } from 'react'
import { useId, useState } from 'react'
import { PenLine } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TRACKER_LIMITS } from '@shared/tracker'
import { numberedTitle } from '@shared/tracker-text'

import { ListBox } from '@agentic-workstation/ui/ListBox'
import { useListBox } from '@agentic-workstation/ui/ListBox.hooks'
import { ListBoxOption } from '@agentic-workstation/ui/ListBoxOption'

import { WAITS_FOR_LIMIT } from './WaitsForField.constants'
import styles from './WaitsForField.module.scss'
import type { WaitsForFieldProps } from './WaitsForField.types'
import {
  matchOf,
  boardSpots,
  chosenRefs,
  candidatesOf,
  spotByNumber,
  withObstacle,
  waitOptionsOf,
  obstacleTextOf,
} from './WaitsForField.utils'
import { WaitChip } from './parts/WaitChip'

/** Нажатие мимо варианта (поле списка, полоса прокрутки) не уводит фокус: набранное ещё не выбрано. */
const keepFocus = (event: MouseEvent) => event.preventDefault()

/**
 * Чего карточка ждёт: задачи доски (ADR 0230) и обстоятельства словами (ADR 0274) - одним полем.
 * Выбранное - чипами с крестиком, за ними строка ввода. Набранное встаёт обстоятельством (номер -
 * карточкой) по Enter или когда поле оставили: иначе Save молча потерял бы его. Карточку берут и из
 * вариантов под полем - по номеру или словам заголовка, кроме самой карточки и тех, кто ждёт её
 * (круг ожидания).
 * Backspace в пустом поле снимает последний чип.
 */
export const WaitsForField = ({
  value,
  obstacles,
  board,
  card,
  onChange,
  onObstacles,
}: WaitsForFieldProps) => {
  const { t } = useTranslation()
  const inputId = useId()
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const spots = boardSpots(board)
  const cards = candidatesOf(spots, card?.id ?? null, value, query, WAITS_FOR_LIMIT)
  const options = isOpen ? waitOptionsOf(query, cards) : []
  const list = useListBox(options.length, query)

  const addObstacle = (text: string) => {
    onObstacles(withObstacle(obstacles, text, crypto.randomUUID()))
    setQuery('')
  }
  const addCard = (id: string) => {
    onChange([...value, id])
    setQuery('')
  }
  const handlePick = (index: number) => {
    const option = options[index]

    if (option?.kind === 'text') addObstacle(option.text)
    else if (option) addCard(option.card.id)
  }
  const handleBlur = () => {
    const text = obstacleTextOf(query)
    const named = spotByNumber(cards, query)

    setIsOpen(false)
    if (text) addObstacle(text)
    else if (named) addCard(named.card.id)
  }
  const removeLast = () => {
    if (obstacles.length > 0) onObstacles(obstacles.slice(0, -1))
    else if (value.length > 0) onChange(value.slice(0, -1))
  }
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (list.handleKeyDown(event, handlePick)) return
    if (event.key === 'Escape' && query) {
      event.preventDefault()
      event.stopPropagation()
      setQuery('')
    }
    if (event.key === 'Backspace' && !query) removeLast()
  }

  return (
    <div className={styles.field}>
      <label className={styles.caption} htmlFor={inputId}>
        {t('tracker.cardModal.waitsFor')}
      </label>
      <div className={styles.box}>
        {chosenRefs(value, spots, card?.blockers ?? []).map((one) => (
          <WaitChip
            key={one.id}
            title={one.title}
            number={one.number}
            done={one.done}
            onRemove={() => onChange(value.filter((id) => id !== one.id))}
          />
        ))}
        {obstacles.map((one) => (
          <WaitChip
            key={one.id}
            title={one.text}
            done={one.done}
            onRemove={() => onObstacles(obstacles.filter(({ id }) => id !== one.id))}
          />
        ))}
        <input
          {...list.comboboxProps}
          id={inputId}
          className={styles.input}
          maxLength={TRACKER_LIMITS.obstacle}
          placeholder={t('tracker.cardModal.waitsForPlaceholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => setIsOpen(true)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
        />
      </div>
      {options.length > 0 && (
        <div className={styles.found} onMouseDown={keepFocus}>
          <ListBox {...list.listBoxProps} label={t('tracker.cardModal.waitsFor')}>
            {options.map((option, index) => (
              <ListBoxOption
                key={option.kind === 'text' ? 'text' : option.card.id}
                id={list.optionId(index)}
                active={index === list.activeIndex}
                onSelect={() => handlePick(index)}
                onActivate={() => list.setActiveIndex(index)}
                {...(option.kind === 'text'
                  ? {
                      icon: PenLine,
                      label: t('tracker.cardModal.waitForText', { text: option.text }),
                      description: t('tracker.cardModal.waitForTextNote'),
                    }
                  : {
                      label: numberedTitle(option.card),
                      highlight: matchOf(numberedTitle(option.card), query),
                      description: option.card.done
                        ? `${option.group.title} · ${t('tracker.cardModal.status.done')}`
                        : option.group.title,
                    })}
              />
            ))}
          </ListBox>
        </div>
      )}
      {isOpen && query && options.length === 0 && (
        <span className={styles.note}>{t('tracker.cardModal.waitsForEmpty')}</span>
      )}
      <span className={styles.note}>{t('tracker.cardModal.waitsForHint')}</span>
    </div>
  )
}
