import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { SLASH_GLYPH, PAPERCLIP_GLYPH } from '../Composer.constants'
import styles from '../Composer.module.scss'
import type { WritingToolsProps } from '../Composer.types'
import { fitStepMark } from '../../composer-fit.hooks'
import type { FitStep } from '../../composer-fit.utils'
import { CallButton } from '../../CallButton/CallButton'

/** Нажатие кнопки не уводит фокус из поля: «/» встаёт в место каретки. */
const keepCaret = (event: MouseEvent) => event.preventDefault()

/**
 * Что делают с сообщением: группа вложений - скрепка (файлы, картинки, папки) и «/», потом
 * кнопка звонка - голосовой звонок в этом чате (ADR 0140, 0262). На узкой панели ряд отдаёт «/»
 * (dropped); скрепка и кнопка звонка остаются. Поиск по разговорам - в меню панели и по ⌘F.
 */
export const WritingTools = ({
  projectPath,
  conversationId,
  canSlash,
  onAttach,
  onSlash,
  dropped,
}: WritingToolsProps) => {
  const { t } = useTranslation()
  const isShown = (step: FitStep) => !dropped.has(step)

  return (
    <div className={styles.toolGroups}>
      <div className={styles.toolGroup}>
        <IconButton
          icon={PAPERCLIP_GLYPH}
          size="sm"
          label={t('agentPanel.composer.attach')}
          onClick={onAttach}
        />
        {isShown('slash') && (
          <IconButton
            {...fitStepMark('slash')}
            icon={SLASH_GLYPH}
            size="sm"
            label={t('agentPanel.composer.slash')}
            disabled={!canSlash}
            onMouseDown={keepCaret}
            onClick={onSlash}
          />
        )}
      </div>
      <div className={styles.toolGroup}>
        <CallButton projectPath={projectPath} conversationId={conversationId} />
      </div>
    </div>
  )
}
