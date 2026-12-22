import { useState } from 'react'
import { CircleDot } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import { useNow } from '../../../lib/now.hooks'
import { useCardComments } from '../../../state/tracker.queries'
import { useActiveProject } from '../../../state/workspace.queries'
import { useCommentActions } from './CardComments.hooks'
import styles from './CardComments.module.scss'
import type { CommentEdit, CardCommentsProps } from './CardComments.types'
import { CommentComposer } from './parts/CommentComposer'
import { CommentItem } from './parts/CommentItem'

/**
 * Лог карточки под описанием (ADR 0236): поле нового комментария и под ним комментарии по времени,
 * свежие сверху (ADR 0268) - открыл карточку и видишь последнее, не листая.
 * Описание - исходная задача, а всё, что случилось потом, человек и ИИ дописывают сюда текстом,
 * скриншотами и файлами; то, что надо проверить к сроку, - открытым пунктом (ADR 0237).
 * «Open only» показывает одни открытые пункты: ждущее видно, не листая лог.
 */
export const CardComments = ({ card }: CardCommentsProps) => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const comments = useCardComments(project, card.id).data ?? []
  const now = useNow(true, 60_000)
  const today = new Date(now).setHours(0, 0, 0, 0)
  const [editing, setEditing] = useState<string | null>(null)
  const [openOnly, setOpenOnly] = useState(false)
  const actions = useCommentActions(card.id)
  const openCount = comments.filter((one) => one.status === 'open').length
  const shown = comments.filter((one) => !openOnly || one.status === 'open').toReversed()
  const handleSave = async (id: string, edit: CommentEdit) => {
    if ((await actions.update(id, edit)).ok) setEditing(null)
  }

  return (
    <section className={styles.log} aria-label={t('tracker.comments.title')}>
      <div className={styles.headingRow}>
        <h4 className={styles.heading}>
          {t('tracker.comments.title')}
          {comments.length > 0 && <span className={styles.count}>{comments.length}</span>}
        </h4>
        <span className={styles.spacer} />
        {(openCount > 0 || openOnly) && (
          <ToggleChip
            size="sm"
            label={t('tracker.comments.openOnly', { count: openCount })}
            leading={<CircleDot className={styles.chipIcon} aria-hidden />}
            pressed={openOnly}
            onChange={setOpenOnly}
          />
        )}
      </div>
      <CommentComposer cardId={card.id} today={today} />
      {shown.length > 0 && (
        <ol className={styles.list}>
          {shown.map((comment) => (
            <li key={comment.id} className={styles.entry}>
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
                  setOpen: (open) => void actions.setOpen(comment.id, open),
                }}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
