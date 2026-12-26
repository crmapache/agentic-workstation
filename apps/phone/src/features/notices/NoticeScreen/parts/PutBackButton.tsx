import { Undo2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../NoticeScreen.module.scss'
import { useCommand } from '../../../../state/commands.hooks'

/** Вернуть в ленту закрытое уборкой ИИ (ADR 0290): следующая уборка его уже не тронет. */
export const PutBackButton = ({ agentId, itemId }: { agentId: string; itemId: string }) => {
  const { t } = useTranslation()
  const putBack = useCommand(agentId, 'inbox.putBack')

  return (
    <div className={styles.actions}>
      <Button
        size="touch"
        variant="secondary"
        icon={Undo2}
        disabled={putBack.isPending}
        onClick={() => putBack.mutate({ itemId })}>
        {t('notices.tidy.putBack')}
      </Button>
    </div>
  )
}
