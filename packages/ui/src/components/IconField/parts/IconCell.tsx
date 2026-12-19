import type { MouseEvent } from 'react'
import { useRef, useEffect } from 'react'
import clsx from 'clsx'

import styles from '../IconField.module.scss'
import type { IconCellProps } from '../IconField.types'
import { IconPlaque } from '../../IconPlaque/IconPlaque'

/** Ячейка сетки значков: плашка как на плитке, вокруг - заливка выделения. */
export const IconCell = ({ id, option, active, chosen, onSelect, onActivate }: IconCellProps) => {
  const ref = useRef<HTMLDivElement>(null)

  // Выделение ушло стрелками за край прокрутки - подтянуть ячейку в видимую часть.
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  // Нажатие не забирает фокус у поля поиска, как у ListBoxOption.
  const handleMouseDown = (event: MouseEvent) => event.preventDefault()

  return (
    <div
      ref={ref}
      id={id}
      role="option"
      aria-label={option.label}
      aria-selected={active}
      className={clsx(styles.cell, chosen && styles.chosen, active && styles.active)}
      onMouseDown={handleMouseDown}
      onMouseMove={active ? undefined : onActivate}
      onClick={onSelect}>
      <IconPlaque icon={option.icon} tone={option.tone} />
    </div>
  )
}
