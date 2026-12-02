import type { KeyboardEvent } from 'react'
import { Trash2 } from 'lucide-react'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'

import styles from '../HistoryScreen.module.scss'
import type { HistoryRowProps } from '../HistoryScreen.types'
import { isDeleteKey } from '../HistoryScreen.utils'

/**
 * Строка истории: пункт меню, который открывает разговор (или возвращает закрытую вкладку), и
 * корзина справа - удалить его насовсем через «точно?» (ADR 0155). Корзина видна под курсором и
 * у строки в фокусе; с клавиатуры - Delete или ⌘⌫ на строке. Внутри пункта меню кнопке не место
 * (кнопка в кнопке), поэтому она рядом с ним.
 */
export const HistoryRow = ({ item, deleteLabel, onDelete }: HistoryRowProps) => {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isDeleteKey(event)) return

    event.preventDefault()
    onDelete()
  }

  return (
    <div className={styles.row} onKeyDown={handleKeyDown}>
      <MenuItem {...item} />
      <span className={styles.rowAction}>
        <IconButton icon={Trash2} size="sm" label={deleteLabel} onClick={onDelete} />
      </span>
    </div>
  )
}
