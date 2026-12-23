import type { MouseEvent } from 'react'
import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-text'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../CardTile.module.scss'
import type { CardRefButtonProps } from '../CardTile.types'
import { useTrackerStore } from '../../tracker.store'

/** Нажатие по номеру не начинает перенос карточки, на которой он стоит. */
const keepCard = (event: MouseEvent) => event.stopPropagation()

/**
 * Номер связанной карточки (ADR 0230) в полосе «Waits for» и метке «Unblocks»: наведение
 * подсвечивает её на доске, нажатие открывает её окно. Та, которую ждать уже не надо, -
 * зачёркнута. Подсказка - номер с заголовком: на плитке места хватает только на номер.
 */
export const CardRefButton = ({ target }: CardRefButtonProps) => {
  const { t } = useTranslation()
  const edit = useTrackerStore((state) => state.edit)
  const point = useTrackerStore((state) => state.point)
  const label = numberedTitle(target)

  const handleClick = (event: MouseEvent) => {
    event.stopPropagation()
    point(null)
    edit({ kind: 'card', cardId: target.id })
  }

  return (
    <Tooltip label={label} placement="top">
      <button
        type="button"
        className={clsx(styles.ref, target.done && styles.refDone)}
        aria-label={t('tracker.card.openRef', { card: label })}
        onMouseDown={keepCard}
        onMouseEnter={() => point(target.id)}
        onMouseLeave={() => point(null)}
        onClick={handleClick}>
        {target.number === null ? target.title : `#${target.number}`}
      </button>
    </Tooltip>
  )
}
