import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Toast } from '@agentic-workstation/ui/Toast'

import { useToastMore } from '../../../lib/toast-more.hooks'
import { useUpdateStatus, useUpdateActions } from '../../../state/updates.queries'
import { updateView, updateOfferOf } from '../../../state/updates.utils'

/**
 * Уведомление о новой версии IDE в углу окна. Само ничего не решает: состояние ведёт главный
 * процесс, слова и кнопки - общие с Settings → Updates (updateView). Крестик убирает только
 * карточку: версия ждёт в настройках и точкой на шестерёнке, пока её не поставят (ADR 0239).
 */
export const UpdateNotice = () => {
  const { t } = useTranslation()
  const { data: status } = useUpdateStatus()
  const { run, dismiss } = useUpdateActions()
  const more = useToastMore()

  if (!status || status.kind === 'idle') return null

  const offer = updateOfferOf(status)

  if (offer?.dismissed) return null

  const view = updateView(t, status)

  return (
    <Toast
      tone={view.tone}
      title={view.title}
      description={view.description}
      more={more}
      progress={view.progress}
      // Пока качается и ставится, закрывать нечего: решение уже принято.
      close={offer ? { label: t('updates.later'), onClose: dismiss } : undefined}
      actions={
        view.actions.length > 0 ? (
          <>
            {view.actions.map((action, index) => (
              <Button
                key={action.id}
                variant={index === 0 ? 'primary' : 'secondary'}
                size="sm"
                data-action={`update-${action.id}`}
                onClick={() => run(action.id)}>
                {action.label}
              </Button>
            ))}
          </>
        ) : undefined
      }
    />
  )
}
