import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { TrackerComment } from '@shared/tracker-comments'

import { splitLog } from '@agentic-workstation/feed-rules/comment-line'
import { Button } from '@agentic-workstation/ui/Button'

import { useNow } from '../../../lib/now.hooks'
import { useCardComments } from '../../../state/tracker.queries'
import { useActiveProject } from '../../../state/workspace.queries'
import { DONE_SHOWN } from './CardComments.constants'
import { useCommentActions } from './CardComments.hooks'
import styles from './CardComments.module.scss'
import type { CommentEdit, CardCommentsProps } from './CardComments.types'
import { CommentComposer } from './parts/CommentComposer'
import { CommentItem } from './parts/CommentItem'
import { DoneComment } from './parts/DoneComment'

/**
 * Лог карточки под описанием (ADR 0236): поле нового комментария и под ним записи, свежие сверху
 * (ADR 0268). Запись - уже случившееся, поэтому стоит одной строкой с галочкой и раскрывается по нажатию, а
 * за последними - кнопка «Show earlier» (ADR 0298). Незакрытые пункты прежних досок (ADR 0237) - целиком и
 * первыми, пока их не решат; новых нет - чего ждут, то подзадача (ADR 0296).
 */
export const CardComments = ({ card }: CardCommentsProps) => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const comments = useCardComments(project, card.id).data ?? []
  const now = useNow(true, 60_000)
  const today = new Date(now).setHours(0, 0, 0, 0)
  const [editing, setEditing] = useState<string | null>(null)
  const [unfolded, setUnfolded] = useState<readonly string[]>([])
  const [isAllShown, setIsAllShown] = useState(false)
  const actions = useCommentActions(card.id)
  const { open, done } = splitLog(comments)
  const shown = isAllShown ? done : done.slice(0, DONE_SHOWN)
  const handleSave = async (id: string, edit: CommentEdit) => {
    if ((await actions.update(id, edit)).ok) setEditing(null)
  }
  const handleToggle = (id: string) => {
    setUnfolded((ids) => (ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]))
  }

  const itemOf = (comment: TrackerComment) => (
    <CommentItem
      comment={comment}
      editing={editing === comment.id}
      today={today}
      actions={{
        edit: () => setEditing(comment.id),
        cancel: () => setEditing(null),
        save: (edit) => void handleSave(comment.id, edit),
        remove: () => void actions.remove(comment.id),
        resolve: (text) => void actions.resolve(comment.id, text),
        reopen: () => void actions.reopen(comment.id),
        makeLog: () => void actions.makeLog(comment.id),
      }}
    />
  )

  return (
    <section className={styles.log} aria-label={t('tracker.comments.title')}>
      <h4 className={styles.heading}>
        {t('tracker.comments.title')}
        {comments.length > 0 && <span className={styles.count}>{comments.length}</span>}
      </h4>
      <CommentComposer cardId={card.id} />
      {open.length > 0 && (
        <ol className={styles.list}>
          {open.map((comment) => (
            <li key={comment.id} className={styles.entry}>
              {itemOf(comment)}
            </li>
          ))}
        </ol>
      )}
      {done.length > 0 && (
        <div className={styles.doneLog}>
          <ol className={styles.doneList}>
            {shown.map((comment) => (
              <li key={comment.id}>
                <DoneComment
                  comment={comment}
                  expanded={unfolded.includes(comment.id)}
                  onToggle={() => handleToggle(comment.id)}>
                  {itemOf(comment)}
                </DoneComment>
              </li>
            ))}
          </ol>
          {done.length > shown.length && (
            <Button size="sm" variant="ghost" onClick={() => setIsAllShown(true)}>
              {t('tracker.comments.showEarlier', { count: done.length - shown.length })}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
