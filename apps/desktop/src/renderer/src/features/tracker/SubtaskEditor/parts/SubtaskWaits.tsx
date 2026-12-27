import type { FormEvent } from 'react'
import { useState } from 'react'
import { clsx } from 'clsx'
import { Hourglass } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SUBTASK_LIMITS } from '@shared/tracker-subtasks'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'
import { TextField } from '@agentic-workstation/ui/TextField'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../SubtaskEditor.module.scss'
import type { SubtaskControlProps } from '../SubtaskEditor.types'

/**
 * Поле «ждём» в панели: открылось - уже можно печатать, Enter сохраняет. Нетронутое ничего не меняет: пока
 * панель открыта, «ждём» мог поправить ИИ.
 */
const WaitsForm = ({ waits, onSave }: { waits: string; onSave: (waits: string) => void }) => {
  const { t } = useTranslation()
  const [from] = useState(waits)
  const [text, setText] = useState(waits)

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSave(text.trim() === from ? waits : text.trim())
  }

  return (
    <form className={styles.panel} onSubmit={handleSubmit}>
      <TextField
        autoFocus
        label={t('tracker.card.waitsFor')}
        placeholder={t('tracker.subtasks.waitsPlaceholder')}
        maxLength={SUBTASK_LIMITS.waits}
        value={text}
        onChange={setText}
      />
      <div className={styles.panelBar}>
        {waits && (
          <Button size="sm" variant="secondary" onClick={() => onSave('')}>
            {t('tracker.subtasks.came')}
          </Button>
        )}
        <span className={styles.spacer} />
        <Button size="sm" variant="primary" type="submit">
          {t('tracker.cardModal.save')}
        </Button>
      </div>
    </form>
  )
}

/**
 * Чего ждёт подзадача: жёлтая метка под текстом, а пока не ждёт - кнопка под рукой справа. «It came» снимает ожидание:
 * шаг снова можно делать, а не отмечен сделанным.
 */
export const SubtaskWaits = ({ subtask, onChange }: SubtaskControlProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { waits, done } = subtask
  const hint = t('tracker.card.waitsFor')

  const handleSave = (next: string) => {
    popover.close()
    if (next !== waits) onChange({ waits: next })
  }

  return (
    <span className={clsx(waits ? styles.waits : [styles.tools, styles.ask, styles.quiet])}>
      <Tooltip label={waits ? `${hint}: ${waits}` : hint} placement="top">
        <button
          type="button"
          className={clsx(styles.control, !waits && styles.bare)}
          aria-label={waits ? `${hint}: ${waits}` : hint}
          {...popover.triggerProps}>
          {waits ? (
            <Badge tone={done ? 'neutral' : 'warning'} variant="soft" icon={Hourglass}>
              {waits}
            </Badge>
          ) : (
            <Hourglass className={styles.controlIcon} aria-hidden />
          )}
        </button>
      </Tooltip>
      <Popover {...popover.popoverProps} width="md">
        {popover.isOpen && <WaitsForm waits={waits} onSave={handleSave} />}
      </Popover>
    </span>
  )
}
