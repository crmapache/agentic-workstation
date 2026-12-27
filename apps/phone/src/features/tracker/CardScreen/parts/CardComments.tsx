import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { splitLog } from '@agentic-workstation/feed-rules/comment-line'
import type {
  TrackerCardWire,
  TrackerFileWire,
  TrackerCommentWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import type { ProviderCaps } from '@agentic-workstation/remote-protocol/wire-types'
import { Lightbox } from '@agentic-workstation/ui/Lightbox'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../CardScreen.module.scss'
import type { CommentWords } from '../CardScreen.types'
import { commentTime, commentAuthor } from '../CardScreen.utils'
import { CommentItem } from './CommentItem'
import { DoneComment } from './DoneComment'

/**
 * Лог карточки под описанием (ADR 0236), только чтение: незакрытые пункты целиком и первыми, сделанное -
 * строками под ними, свежие сверху, как в окне (ADR 0268, 0298).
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
  const [unfolded, setUnfolded] = useState<readonly string[]>([])
  const comments = card.comments ?? []
  const { open, done } = splitLog(comments)
  const earlier = card.earlierComments ?? 0
  const words: CommentWords = {
    author: (author, via) => commentAuthor(t, author, via, providers),
    moment: (at) => commentTime(t, at, today, card.clock),
  }

  const handleOpen = (file: TrackerFileWire) => {
    setShown(file)
    setIsShown(true)
  }

  const handleToggle = (id: string) => {
    setUnfolded((ids) => (ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]))
  }

  const itemOf = (comment: TrackerCommentWire) => (
    <CommentItem
      key={comment.id}
      comment={comment}
      words={words}
      today={today}
      clock={card.clock}
      onOpen={handleOpen}
    />
  )

  if (comments.length === 0 && earlier === 0) return null

  return (
    <>
      <Section size="sm" title={t('tracker.comments.title')} count={comments.length + earlier}>
        <div className={styles.log}>
          {open.map(itemOf)}
          {done.map((comment) => (
            <DoneComment
              key={comment.id}
              comment={comment}
              words={words}
              expanded={unfolded.includes(comment.id)}
              onToggle={() => handleToggle(comment.id)}>
              {itemOf(comment)}
            </DoneComment>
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
