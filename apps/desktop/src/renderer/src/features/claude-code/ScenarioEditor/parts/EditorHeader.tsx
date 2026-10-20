import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { isBlocking } from '@shared/claude-scenario-rules'

import { Badge } from '@amazing-ide/ui/Badge'
import { Button } from '@amazing-ide/ui/Button'
import { IconButton } from '@amazing-ide/ui/IconButton'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import styles from '../ScenarioEditor.module.scss'
import type { EditorHeaderProps } from '../ScenarioEditor.types'
import { editorSubtitle } from '../ScenarioEditor.utils'

/**
 * Шапка редактора: стрелка назад (то же, что Cancel), имя и «This repository · 2 stages ·
 * 7 cards», сколько находок (сами они - под оглавлением) и Cancel / Save. Несохранённый
 * сценарий Cancel выбрасывает, поэтому кнопка так и называется.
 */
export const EditorHeader = ({
  draft,
  fresh,
  problems,
  saving,
  onCancel,
  onSave,
}: EditorHeaderProps) => {
  const { t } = useTranslation()

  return (
    <header className={styles.head}>
      <IconButton
        icon={ArrowLeft}
        label={t('claudeCode.scenarios.editor.back')}
        onClick={onCancel}
      />
      <div className={styles.titles}>
        <span className={styles.title}>
          {draft.name.trim() || t('claudeCode.scenarios.editor.untitled')}
        </span>
        <span className={styles.subtitle}>{editorSubtitle(t, draft, fresh)}</span>
      </div>
      <div className={styles.headActions}>
        {problems.length > 0 && (
          <Tooltip label={t('claudeCode.scenarios.editor.issuesHint')}>
            <Badge tone={problems.some(isBlocking) ? 'danger' : 'warning'}>
              {t('claudeCode.scenarios.editor.issues', { count: problems.length })}
            </Badge>
          </Tooltip>
        )}
        <Button size="sm" variant="secondary" onClick={onCancel}>
          {fresh ? t('claudeCode.scenarios.editor.discard') : t('common.cancel')}
        </Button>
        <Button size="sm" variant="primary" disabled={saving} onClick={onSave}>
          {t('claudeCode.scenarios.editor.save')}
        </Button>
      </div>
    </header>
  )
}
