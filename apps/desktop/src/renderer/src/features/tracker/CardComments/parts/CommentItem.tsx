import { useState } from 'react'
import { clsx } from 'clsx'
import {
  User,
  Pencil,
  Trash2,
  CircleDot,
  RotateCcw,
  CircleCheck,
  MessageSquare,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Button } from '@agentic-workstation/ui/Button'

import { useCommentWords } from '../CardComments.hooks'
import styles from '../CardComments.module.scss'
import type { CommentItemProps } from '../CardComments.types'
import { authorProvider } from '../CardComments.utils'
import { ActionsMenu } from '../../ActionsMenu/ActionsMenu'
import type { ActionLeaf } from '../../ActionsMenu/ActionsMenu.types'
import { CardDescription } from '../../CardModal/parts/CardDescription'
import { AI_ICON } from '../../../../lib/ai-icon.constants'
import { PROVIDER_ICONS } from '../../../../lib/provider-panels.constants'
import { CommentEditor } from './CommentEditor'
import { CommentFiles } from './CommentFiles'
import { CommentResolve } from './CommentResolve'
import { CommentStatus } from './CommentStatus'
import { ResolutionLine } from './ResolutionLine'

/**
 * Комментарий в логе карточки: кто написал (человек или ИИ - значком провайдера, именем и тем,
 * откуда он), когда и правили ли, метка пункта, текст разметкой, как описание, и файлы. У
 * открытого пункта - «Resolve» (с пояснением), у решённого - «Reopen»; решённый тише и со строкой
 * решения, но на своём месте (ADR 0237). Меню «⋯» - править, пункт ↔ запись лога, удалить.
 */
export const CommentItem = ({ comment, editing, today, actions }: CommentItemProps) => {
  const { t } = useTranslation()
  const words = useCommentWords()
  const [resolving, setResolving] = useState(false)
  const provider = authorProvider(comment.author)
  const Icon =
    comment.author.kind === 'person' ? User : provider ? PROVIDER_ICONS[provider] : AI_ICON
  const author = words.author(comment.author)
  const when = words.moment(comment.createdAt)
  const open = comment.status === 'open'
  const items: ActionLeaf[] = [
    { key: 'edit', icon: Pencil, label: t('tracker.comments.edit'), onSelect: actions.edit },
    ...(comment.status === null
      ? [
          {
            key: 'open',
            icon: CircleDot,
            label: t('tracker.comments.makeOpen'),
            onSelect: () => actions.setOpen(true),
          },
        ]
      : open
        ? [
            {
              key: 'log',
              icon: MessageSquare,
              label: t('tracker.comments.makeLog'),
              onSelect: () => actions.setOpen(false),
            },
          ]
        : []),
    {
      key: 'delete',
      icon: Trash2,
      label: t('tracker.comments.delete'),
      danger: true,
      onSelect: actions.remove,
    },
  ]
  const handleResolve = (text: string) => {
    setResolving(false)
    actions.resolve(text)
  }

  return (
    <article className={clsx(styles.comment, comment.status === 'resolved' && styles.resolved)}>
      <header className={styles.commentHead} data-case={letterCase(author)}>
        <Icon className={styles.authorIcon} aria-hidden />
        <span className={styles.author}>{author}</span>
        <span className={styles.when}>
          {comment.editedAt === null ? when : t('tracker.comments.edited', { when })}
        </span>
        <CommentStatus comment={comment} today={today} />
        <span className={styles.spacer} />
        {!editing && open && !resolving && (
          <Button size="sm" variant="ghost" icon={CircleCheck} onClick={() => setResolving(true)}>
            {t('tracker.comments.resolve')}
          </Button>
        )}
        {!editing && comment.status === 'resolved' && (
          <Button size="sm" variant="ghost" icon={RotateCcw} onClick={actions.reopen}>
            {t('tracker.comments.reopen')}
          </Button>
        )}
        {!editing && <ActionsMenu label={t('tracker.comments.menu')} items={items} />}
      </header>
      {editing ? (
        <CommentEditor
          comment={comment}
          today={today}
          onCancel={actions.cancel}
          onSave={actions.save}
        />
      ) : (
        <div className={styles.commentBody}>
          {comment.text && <CardDescription text={comment.text} />}
          <CommentFiles files={comment.files} />
        </div>
      )}
      {comment.resolution && <ResolutionLine resolution={comment.resolution} />}
      {resolving && (
        <CommentResolve onCancel={() => setResolving(false)} onResolve={handleResolve} />
      )}
    </article>
  )
}
