import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  TrackerCardWire,
  TrackerFileWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import type { ProviderCaps } from '@agentic-workstation/remote-protocol/wire-types'
import { Lightbox } from '@agentic-workstation/ui/Lightbox'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../CardScreen.module.scss'
import type { CommentWords } from '../CardScreen.types'
import { commentTime, commentAuthor } from '../CardScreen.utils'
import { CommentItem } from './CommentItem'

/**
 * Лог карточки под описанием (ADR 0236), только чтение: свежие сверху, как в окне (ADR 0268).
 * Старшие, что не уехали на телефон, - строкой под ними (открытые пункты IDE не оставляет за ней никогда, ADR
 * 0237). Картинка по нажатию - крупно, но это миниатюра, и подпись говорит, что оригинал в IDE.
 * IDE старше лога комментариев не шлёт - раздела нет.
 */
export const CardComments = ({
  card,
  providers,
  today,
}: {
  card: TrackerCardWire
  providers: readonly ProviderCaps[]
  today: string
}) => {
  const { t } = useTranslation()
  const [shown, setShown] = useState<TrackerFileWire | null>(null)
  // Открытость - отдельно от картинки: закрываясь, окно держит её, а не мигает «загружается».
  const [isShown, setIsShown] = useState(false)
  const comments = (card.comments ?? []).toReversed()
  const earlier = card.earlierComments ?? 0
  const words: CommentWords = {
    author: (author, via) => commentAuthor(t, author, via, providers),
    moment: (at) => commentTime(t, at, today, card.clock),
  }

  const handleOpen = (file: TrackerFileWire) => {
    setShown(file)
    setIsShown(true)
  }

  if (comments.length === 0 && earlier === 0) return null

  return (
    <>
      <Section size="sm" title={t('tracker.comments.title')} count={comments.length + earlier}>
        <div className={styles.log}>
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              words={words}
              today={today}
              clock={card.clock}
              onOpen={handleOpen}
            />
          ))}
          {earlier > 0 && (
            <p className={styles.earlier}>{t('tracker.comments.earlier', { count: earlier })}</p>
          )}
        </div>
      </Section>
      <Lightbox
        open={isShown}
        src={shown?.thumbnail ?? null}
        alt={shown?.name ?? ''}
        loadingLabel={t('photo.loading')}
        caption={t('photo.previewShown')}
        closeLabel={t('common.close')}
        closeSize="touch"
        onClose={() => setIsShown(false)}
      />
    </>
  )
}
