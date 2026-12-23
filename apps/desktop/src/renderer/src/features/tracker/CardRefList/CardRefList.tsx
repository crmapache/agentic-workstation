import { clsx } from 'clsx'

import { numberedTitle } from '@shared/tracker-text'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import { useTrackerStore } from '../tracker.store'
import { CardNumber } from '../CardNumber/CardNumber'
import styles from './CardRefList.module.scss'
import type { CardRefListProps } from './CardRefList.types'

/**
 * Связанные карточки в окне карточки (ADR 0230): галочка-состояние, номер и заголовок строкой.
 * Нажатие открывает ту карточку в том же окне. Ту, которую ждать уже не надо, - зачёркнутой.
 */
export const CardRefList = ({ refs }: CardRefListProps) => {
  const edit = useTrackerStore((state) => state.edit)

  return (
    <ul className={styles.list}>
      {refs.map((one) => (
        <li key={one.id}>
          <button
            type="button"
            className={styles.row}
            onClick={() => edit({ kind: 'card', cardId: one.id })}>
            <ChoiceMark shape="square" checked={one.done} tone="success" />
            <span
              className={clsx(styles.title, one.done && styles.done)}
              data-case={letterCase(numberedTitle(one))}>
              <CardNumber number={one.number} size="xs" />
              {one.title}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
