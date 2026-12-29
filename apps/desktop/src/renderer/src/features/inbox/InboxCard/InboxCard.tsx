import { useState } from 'react'
import clsx from 'clsx'
import { X, Undo2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { outcomeOf, isInboxAsking } from '@shared/inbox'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Card } from '@agentic-workstation/ui/Card'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { TextField } from '@agentic-workstation/ui/TextField'

import { useInboxActions } from '../inbox.actions'
import { KIND_ICONS, CLOCK_TICK_MS } from '../inbox.constants'
import { useInboxStore } from '../inbox.store'
import { expandedByDefault } from '../inbox.utils'
import { NoticeMenu } from '../NoticeMenu/NoticeMenu'
import { NoticeRating } from '../NoticeRating/NoticeRating'
import { momentLabel } from '../../../lib/dates.utils'
import { useNow } from '../../../lib/now.hooks'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import { useProjectOwner } from '../../../state/project-owner.hooks'
import styles from './InboxCard.module.scss'
import type { InboxCardProps } from './InboxCard.types'
import { buttonsOf, subjectOf } from './InboxCard.utils'
import { ItemBody } from './parts/ItemBody'
import { ItemButtons } from './parts/ItemButtons'
import { QuestionAnswer } from './parts/QuestionAnswer'

/**
 * Уведомление карточкой: вид (вопрос, отчёт, напоминание) с иконкой, а у уведомления проекта - с
 * его значком на месте иконки и именем первым в строке (ADR 0238); от кого и когда, суть и
 * кнопки ответа. Ждущее ответа - тоном внимания, непрочитанное в ленте - меткой «New». Закрытое
 * говорит, чем закрыто, без кнопок ответа, а закрытое уборкой ИИ - почему, и его можно вернуть (ADR
 * 0290). «В новый чат» и «Copy link» в меню «⋯» - у любого (ADR 0256), пальцы вверх и вниз - у
 * любого показанного (ADR 0308).
 * На виде уведомлений свёрнута до шапки, кроме ждущей ответа (collapsible). Та же карточка стоит в окне прогона задания
 * (через InboxCardContext).
 */
export const InboxCard = ({
  item,
  highlighted = false,
  collapsible = false,
  inRun = false,
}: InboxCardProps) => {
  const { t } = useTranslation()
  const actions = useInboxActions()
  const chosen = useInboxStore((state) => state.expanded[item.id])
  const setExpanded = useInboxStore((state) => state.setExpanded)
  const [feedback, setFeedback] = useState('')
  // «Today 09:00» стареет: полночь делает его «Yesterday».
  const now = useNow(true, CLOCK_TICK_MS)
  const clockFormat = useClockFormat()
  // В окне прогона проект уже в шапке окна - карточке там хватает своей иконки.
  const owner = useProjectOwner(item.projectPath)
  const isOpen = item.doneAt === 0
  const isExpanded = chosen ?? expandedByDefault(item)
  // Непрочитанное в ленте - меткой «New» у крестика: в окне прогона карточка и так то, что читают.
  const isUnread = collapsible && isOpen && item.readAt === 0
  const shownAt = item.arrivedAt || item.deliverAt
  const when = momentLabel(
    shownAt,
    now,
    {
      today: t('inbox.nearDays.today'),
      tomorrow: t('inbox.nearDays.tomorrow'),
      yesterday: t('inbox.nearDays.yesterday'),
    },
    clockFormat,
  )
  // Свёрнутая говорит и о чём она: тема сообщения ИИ иначе стоит только в теле.
  const isFolded = collapsible && !isExpanded
  const meta = [
    isFolded && subjectOf(item),
    item.source,
    item.arrivedAt ? when : t('inbox.meta.due', { when }),
  ]
    .filter(Boolean)
    .join(' · ')
  const outcome = outcomeOf(item)
  const outcomeText =
    outcome.kind === 'word'
      ? t(`inbox.outcomes.${outcome.key}`, { defaultValue: outcome.key })
      : outcome.kind === 'action'
        ? t(`inbox.actions.${outcome.key}`, { defaultValue: outcome.key })
        : outcome.text

  return (
    <div className={clsx(styles.item, highlighted && styles.highlighted)} data-inbox-item={item.id}>
      <Card
        tone={isOpen && (isInboxAsking(item) || item.tone === 'attention') ? 'accent' : 'neutral'}
        icon={KIND_ICONS[item.kind]}
        owner={inRun ? undefined : owner}
        title={t(`inbox.kinds.${item.kind}`)}
        description={meta}
        collapse={
          collapsible
            ? {
                expanded: isExpanded,
                label: isExpanded ? t('inbox.actions.collapse') : t('inbox.actions.expand'),
                onToggle: () => setExpanded(item.id, !isExpanded),
              }
            : undefined
        }
        menu={<NoticeMenu item={item} />}
        actions={
          <>
            {isUnread && (
              <Badge tone="accent" variant="soft">
                {t('inbox.meta.unread')}
              </Badge>
            )}
            <NoticeRating item={item} />
            {isOpen && (
              <IconButton
                icon={X}
                size="sm"
                label={t('inbox.actions.dismiss')}
                onClick={() => void actions.dismiss([item.id])}
              />
            )}
            {item.tidied && (
              <IconButton
                icon={Undo2}
                size="sm"
                label={t('inbox.actions.putBack')}
                onClick={() => void actions.putBack(item.id)}
              />
            )}
          </>
        }>
        <div className={styles.body}>
          <ItemBody item={item} />
          {isOpen && item.kind === 'question' && <QuestionAnswer item={item} />}
          {isOpen && item.kind === 'plan' && (
            <TextField
              label={t('inbox.plan.feedback')}
              placeholder={t('inbox.plan.feedbackPlaceholder')}
              value={feedback}
              onChange={setFeedback}
            />
          )}
          {isOpen && <ItemButtons item={item} text={feedback} actions={buttonsOf(item, inRun)} />}
          {!isOpen && (
            <div className={styles.outcome}>
              {item.tidied?.reason
                ? t('inbox.meta.tidied', { reason: item.tidied.reason })
                : t('inbox.meta.outcome', { outcome: outcomeText })}
            </div>
          )}
          {item.progress && (
            <div className={styles.outcome}>{t(`inbox.progress.${item.progress.state}`)}</div>
          )}
        </div>
      </Card>
    </div>
  )
}
