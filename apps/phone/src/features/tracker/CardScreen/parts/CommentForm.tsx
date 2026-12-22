import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { TextArea } from '@agentic-workstation/ui/TextArea'

import styles from '../CardScreen.module.scss'
import { useCommand } from '../../../../state/commands.hooks'

/** Длиннее запись лога с телефона не нужна: это реплика, а не документ. */
const COMMENT_MAX = 20_000

/**
 * Новая запись в лог карточки (ADR 0236, 0259) от человека. Файлы к ней прикладывают за столом:
 * у телефона нет папки трекера. Ушла - поле пустеет, запись придёт с новой версией доски.
 */
export const CommentForm = ({
  agentId,
  projectKey,
  cardId,
}: {
  agentId: string
  projectKey: string
  cardId: string
}) => {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const apply = useCommand(agentId, 'tracker.apply')

  const handleAdd = async () => {
    const said = text.trim()

    if (!said) return

    const data = await apply
      .mutateAsync({ projectKey, op: { kind: 'comment.add', cardId, text: said } })
      .catch(() => null)

    if (data) setText('')
  }

  return (
    <div className={styles.commentForm}>
      <TextArea
        label={t('cardEdit.comment.label')}
        hideLabel
        placeholder={t('cardEdit.comment.placeholder')}
        value={text}
        maxLength={COMMENT_MAX}
        onChange={setText}
      />
      <Button
        size="touch"
        disabled={!text.trim() || apply.isPending}
        onClick={() => void handleAdd()}>
        {t('cardEdit.comment.send')}
      </Button>
    </div>
  )
}
