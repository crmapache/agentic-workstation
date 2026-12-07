import { Copy, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { CopyActionProps } from '../EntryDetails.types'
import { useCopy } from '../../../../lib/clipboard.hooks'

/**
 * Кнопка копии в строке записи: на пару секунд - галочка. Логин и открытое поле окно пишет
 * само, секрет - главный процесс (copy возвращает обещание); его отказ галочки не ставит.
 */
export const CopyAction = ({ label, copy }: CopyActionProps) => {
  const { t } = useTranslation()
  const { isCopied, copy: run } = useCopy()

  return (
    <IconButton
      icon={isCopied ? Check : Copy}
      label={isCopied ? t('vault.actions.copied') : label}
      onClick={() => run(copy())}
    />
  )
}
