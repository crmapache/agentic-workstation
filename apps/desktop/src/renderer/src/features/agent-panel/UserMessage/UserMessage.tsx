import { memo, useState } from 'react'
import { Mic } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { DraftChip } from '@shared/message-draft'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { chipLabel } from '../chips.utils'
import { useFeedScope } from '../feed-scope.context'
import { useMessageDraft } from '../message.hooks'
import type { PictureSource } from '../picture.types'
import { autoWhy } from '../CarryOnRow/CarryOnRow.utils'
import { PictureLightbox } from '../PictureLightbox/PictureLightbox'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import styles from './UserMessage.module.scss'
import type { OpenedPicture, UserMessageProps } from './UserMessage.types'
import { formatClock } from './UserMessage.utils'
import { EditorLine } from './parts/EditorLine'
import { MessageActions } from './parts/MessageActions'
import { MessageBody } from './parts/MessageBody'

/**
 * Сообщение человека - карточка с рамкой (как в ACC): в шапке «YOU» и время, в углу
 * кнопки. Ниже - цитаты, с которыми оно ушло (без них вопрос «а почему?» висит в
 * воздухе), слова с живыми ссылками и чипы вложений, строка редактора. Картинки -
 * только чипами: показывают себя под курсором, по нажатию - крупно.
 */
export const UserMessage = memo(({ item }: UserMessageProps) => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()
  const { conversationId, author } = useFeedScope()
  const draft = useMessageDraft(conversationId, item)
  const [openedPicture, setOpenedPicture] = useState<OpenedPicture | null>(null)
  const why = autoWhy(item.auto, t)

  const handleOpenPicture = (source: PictureSource, chip: DraftChip) =>
    setOpenedPicture({ source, label: chipLabel(chip) })

  const handleClosePicture = () => setOpenedPicture(null)

  return (
    <div className={styles.userMessage}>
      <div className={styles.head}>
        {/* Кто и как сказал - одна пара: микрофон уточняет «YOU», а время стоит отдельно. */}
        <span className={styles.who}>
          {/* Написала панель (продолжение оборванной работы) - PANEL, причина в подсказке. */}
          <Tooltip label={why} disabled={!why} placement="top">
            <span className={styles.label}>
              {item.auto ? t('agentPanel.carryOn.label') : author || t('agentPanel.message.you')}
            </span>
          </Tooltip>
          {/* Сказано голосом в звонке (ADR 0104): микрофон, язык - в подсказке. */}
          {item.voice && (
            <Tooltip
              label={t('agentPanel.message.voice', { lang: item.voice.lang })}
              placement="top">
              <Mic
                className={styles.voice}
                aria-label={t('agentPanel.message.voice', { lang: item.voice.lang })}
              />
            </Tooltip>
          )}
        </span>
        <span className={styles.time}>{formatClock(item.time, clockFormat)}</span>
      </div>
      <MessageActions item={item} draft={draft} />
      {draft.quotes.map((quote, index) => (
        <blockquote key={index} className={styles.quote}>
          {quote}
        </blockquote>
      ))}
      <MessageBody tokens={draft.tokens} messageId={item.id} onOpenPicture={handleOpenPicture} />
      {openedPicture && (
        <PictureLightbox
          source={openedPicture.source}
          label={openedPicture.label}
          onClose={handleClosePicture}
        />
      )}
      {item.editor && <EditorLine editor={item.editor} />}
    </div>
  )
})

UserMessage.displayName = 'UserMessage'
