import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { TextArea } from '@agentic-workstation/ui/TextArea'

import styles from '../CardComments.module.scss'
import type { CommentResolveProps } from '../CardComments.types'

/**
 * Решить пункт (ADR 0237): как решён - цитата ответа, ссылка на сообщение, что сделано. Пояснение
 * не обязательно, но оно и есть смысл строки решения: через неделю видно, на что опирались.
 */
export const CommentResolve = ({ onCancel, onResolve }: CommentResolveProps) => {
  const { t } = useTranslation()
  const [text, setText] = useState('')

  return (
    <div className={styles.editor}>
      <TextArea
        label={t('tracker.comments.resolveLabel')}
        hideLabel
        placeholder={t('tracker.comments.resolvePlaceholder')}
        value={text}
        onChange={setText}
      />
      <div className={styles.composerBar}>
        <span className={styles.spacer} />
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t('tracker.comments.cancel')}
        </Button>
        <Button size="sm" variant="primary" onClick={() => onResolve(text)}>
          {t('tracker.comments.resolve')}
        </Button>
      </div>
    </div>
  )
}
