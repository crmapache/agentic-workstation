import { useTranslation } from 'react-i18next'

import { PEN_TOOLS, ERASE_ICON } from '../WalkthroughPanel.constants'
import styles from '../WalkthroughPanel.module.scss'
import type { ShowToolsProps } from '../WalkthroughPanel.types'
import { PenButton } from './PenButton'
import { ToolButton } from './ToolButton'

/**
 * Инструменты человека на весь звонок с экраном (ADR 0135, 0138, 0153): маркер и «стереть» свои
 * пометки. Человек обводит, подчёркивает или закрашивает и говорит, о чём это: модель видит
 * пометки. Пока маркер в руке, ИИ мышь не трогает.
 */
export const ShowTools = ({ tools, onPick, onErase }: ShowToolsProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.group} role="group" aria-label={t('walkthrough.panel.tools')}>
      <span className={styles.divider} aria-hidden />
      {PEN_TOOLS.map(({ pen, icon, labelKey }) => (
        <PenButton
          key={pen}
          pen={pen}
          icon={icon}
          label={t(labelKey)}
          active={tools.pen === pen}
          onPick={onPick}
        />
      ))}
      <ToolButton
        icon={ERASE_ICON}
        label={t('walkthrough.panel.erase')}
        disabled={!tools.hasStrokes}
        onPress={onErase}
      />
    </div>
  )
}
