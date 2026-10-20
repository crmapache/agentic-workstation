import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { IMPROVE_INSTRUCTIONS } from '@shared/claude-draft'

import { Button } from '@amazing-ide/ui/Button'

import { useClaudeActions } from '../claude-actions.hooks'
import { usePanelPrefs } from '../claude.queries'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import styles from './ImprovePromptScreen.module.scss'

/**
 * Settings → Improve prompt: чем кнопка-звёздочка переписывает черновик (как в ACC).
 * Встроенный текст стоит подсказкой, а не значением: сохранённый значением, он стал бы
 * копией, и его правка в IDE ни до кого не доехала бы. Пишется при уходе из поля, а не на
 * каждую букву. Кнопка - открыть встроенный на правку или вернуться к нему.
 */
export const ImprovePromptScreen = () => {
  const { t } = useTranslation()
  const { improveInstructions } = usePanelPrefs()
  const { setPrefs } = useClaudeActions()
  const [text, setText] = useState(improveInstructions)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const isCustom = text.trim() !== ''

  const save = (next: string) => {
    setText(next)

    if (next.trim() !== improveInstructions.trim()) {
      void setPrefs({ improveInstructions: next.trim() })
    }
  }

  const handleToggle = () => {
    if (isCustom) return save('')

    save(IMPROVE_INSTRUCTIONS)
    fieldRef.current?.focus()
  }

  return (
    <PanelScreen title={t('claudeCode.menu.titles.improvePrompt.title')}>
      <p className={styles.note}>{t('claudeCode.improvePrompt.note')}</p>
      <label className={styles.field}>
        <span className={styles.label}>{t('claudeCode.improvePrompt.label')}</span>
        <textarea
          ref={fieldRef}
          className={styles.instructions}
          value={text}
          placeholder={IMPROVE_INSTRUCTIONS}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => save(text)}
        />
      </label>
      <p className={styles.note}>{t('claudeCode.improvePrompt.emptyMeans')}</p>
      <p className={styles.note}>{t('claudeCode.improvePrompt.builtInLanguage')}</p>
      <div className={styles.actions}>
        <Button size="sm" variant="secondary" onClick={handleToggle}>
          {isCustom
            ? t('claudeCode.improvePrompt.backToBuiltIn')
            : t('claudeCode.improvePrompt.editBuiltIn')}
        </Button>
      </div>
    </PanelScreen>
  )
}
