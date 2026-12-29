import { useMemo } from 'react'

import type { ToolInput } from '@shared/conversation-feed'

import { PREVIEW_DIFF_ROWS } from '../PermissionPrompt.constants'
import styles from '../PermissionPrompt.module.scss'
import type { PermissionPreviewProps } from '../PermissionPrompt.types'
import { editRows } from '../../diff.utils'
import { inputText } from '../../panel.utils'
import { DiffView } from '../../DiffView/DiffView'

/** Адрес показывается адресом, только когда кроме него ничего нет: решать по одному полю нельзя. */
const wholeInput = (input: ToolInput): string =>
  (Object.keys(input).length === 1 && inputText(input, 'url')) || JSON.stringify(input, null, 2)

/**
 * Что именно разрешают: команда целиком (и у наблюдателя), дифф правки, адрес. Решать надо
 * по сути действия, а не по имени инструмента.
 */
export const PermissionPreview = ({ request }: PermissionPreviewProps) => {
  const { action, input } = request
  const rows = useMemo(() => editRows({ action, result: null }), [action])

  if (action.kind === 'command' && action.command) {
    return <pre className={styles.command}>{`$ ${action.command}`}</pre>
  }

  // Наблюдатель исполняет команду оболочки или открывает сокет - разрешают именно их.
  if (action.kind === 'monitor' && (action.command || action.url)) {
    return (
      <pre className={styles.command}>{action.command ? `$ ${action.command}` : action.url}</pre>
    )
  }

  if (rows.length > 0) {
    return (
      <div className={styles.diff}>
        <DiffView rows={rows} collapsedRows={PREVIEW_DIFF_ROWS} />
      </div>
    )
  }

  return (
    <pre className={styles.command}>
      {action.kind === 'web' ? action.target : wholeInput(input)}
    </pre>
  )
}
