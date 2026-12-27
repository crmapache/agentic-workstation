import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Toast } from '@agentic-workstation/ui/Toast'

import { useTrackerActions } from '../tracker.actions'
import { DAY_TICK_MS, NOTICE_CLOSE_MS, SORTED_CLOSE_MS } from '../tracker.constants'
import { useDueLabel, useFailureText } from '../tracker.hooks'
import { useTrackerStore } from '../tracker.store'
import { useNow } from '../../../lib/now.hooks'
import { objectKey } from '../../../lib/object-key'

/**
 * Карточки трекера в углу окна: отказ правки или отправки (по коду) и «Undo» только что
 * удалённого, сдвинутой повторяющейся карточки или отсортированной ИИ группы (ADR 0275: с
 * объяснением порядка). «Undo» уходит само, отказ висит, пока его не закроют. Открыто окно карточки -
 * они в том же углу, но поверх него (noticeHost).
 */
export const TrackerNotice = () => {
  const { t } = useTranslation()
  const failure = useTrackerStore((state) => state.failure)
  const undo = useTrackerStore((state) => state.undo)
  const dismiss = useTrackerStore((state) => state.dismiss)
  const offerUndo = useTrackerStore((state) => state.offerUndo)
  const host = useTrackerStore((state) => state.noticeHost)
  const { apply } = useTrackerActions()
  const failureText = useFailureText()
  // Часы идут, только пока видна подпись нового срока: окно живёт сутками, и «Tomorrow» без
  // обновления на следующий день читалось бы неправдой.
  const now = useNow(undo?.kind === 'repeat', DAY_TICK_MS)
  const repeatDue = useDueLabel(
    undo?.kind === 'repeat' ? undo.due : null,
    new Date(now).setHours(0, 0, 0, 0),
  )

  const sorted = undo?.kind === 'sort' ? undo : null
  const title = sorted
    ? t(sorted.op ? 'tracker.undo.sort' : 'tracker.undo.sortSame', { group: sorted.title })
    : undo && undo.kind !== 'sort'
      ? t(`tracker.undo.${undo.kind}`, { when: repeatDue })
      : ''

  const handleUndo = async () => {
    offerUndo(null)

    if (undo?.kind === 'repeat') {
      for (const op of undo.ops) await apply(op, undo.projectId)
    } else if (undo?.kind === 'sort') {
      if (undo.op) await apply(undo.op, undo.projectId)
    } else if (undo) await apply({ kind: 'undelete', ids: undo.ids }, undo.projectId)
  }

  const isEmpty = !undo && !failure

  // Верхний слой складывается по порядку показа: место встаёт над окном, когда есть что показать.
  useEffect(() => {
    if (!host || isEmpty) return

    host.showPopover()

    return () => host.hidePopover()
  }, [host, isEmpty])

  const cards = (
    <>
      {undo && (
        <Toast
          key={objectKey(undo)}
          title={title}
          description={sorted?.why || undefined}
          close={{
            label: t('common.close'),
            onClose: () => offerUndo(null),
            autoCloseMs: sorted ? SORTED_CLOSE_MS : NOTICE_CLOSE_MS,
          }}
          actions={
            // Порядок уже был верным - возвращать нечего.
            (!sorted || sorted.op) && (
              <Button variant="secondary" size="sm" onClick={() => void handleUndo()}>
                {t('tracker.undo.action')}
              </Button>
            )
          }
        />
      )}
      {failure && (
        <Toast
          tone="danger"
          title={failureText(failure)}
          close={{ label: t('common.close'), onClose: dismiss }}
        />
      )}
    </>
  )

  return host ? createPortal(cards, host) : cards
}
