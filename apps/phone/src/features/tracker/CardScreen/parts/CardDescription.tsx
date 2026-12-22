import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Fold } from '@agentic-workstation/ui/Fold'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../CardScreen.module.scss'
import { Markdown } from '../../../../shell/Markdown/Markdown'

/**
 * Описание карточки листом. Есть комментарии (hasLog) - длинное свёрнуто до первых строк, чтобы
 * последние из них были видны сразу, как в окне (ADR 0268). Решается при открытии: первая запись,
 * отправленная отсюда, не сворачивает описание, которое человек читает.
 */
export const CardDescription = ({ text, hasLog }: { text: string; hasLog: boolean }) => {
  const { t } = useTranslation()
  const [folds] = useState(hasLog)

  return (
    <Section size="sm" title={t('tracker.description')}>
      <div className={styles.description}>
        {folds ? (
          <Fold size="touch" showLabel={t('common.showMore')} hideLabel={t('common.showLess')}>
            <Markdown text={text} />
          </Fold>
        ) : (
          <Markdown text={text} />
        )}
      </div>
    </Section>
  )
}
