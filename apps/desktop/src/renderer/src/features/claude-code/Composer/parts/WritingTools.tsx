import type { MouseEvent } from 'react'
import { Slash, Search, Sparkles, Paperclip, ListOrdered } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'

import styles from '../Composer.module.scss'
import type { WritingToolsProps } from '../Composer.types'
import { fitStepMark } from '../../composer-fit.hooks'
import type { FitStep } from '../../composer-fit.utils'

/** Нажатие кнопки не уводит фокус из поля: «/» встаёт в место каретки, ответ - в поле. */
const keepCaret = (event: MouseEvent) => event.preventDefault()

/**
 * Что делают с сообщением, в порядке ACC: звёздочка «улучшить промпт» - первой, потом
 * группа вложений: скрепка (файлы, картинки, папки) и «/», потом лупа - поиск по
 * разговорам - и ступеньки сценариев. Звёздочка неактивна на пустом поле и у «!». На
 * узкой панели ряд отдаёт «/», лупу и звёздочку (dropped); скрепка и сценарии остаются.
 */
export const WritingTools = ({
  canImprove,
  isImproving,
  isRetry,
  isShell,
  canSlash,
  onImprove,
  onAttach,
  onSlash,
  onSearch,
  onScenarios,
  dropped,
}: WritingToolsProps) => {
  const { t } = useTranslation()
  const improveLabel = isShell
    ? t('claudeCode.improve.terminal')
    : isRetry
      ? t('claudeCode.improve.again')
      : t('claudeCode.improve.button')

  const isShown = (step: FitStep) => !dropped?.has(step)
  const hasSearch = onSearch && isShown('search')

  return (
    <div className={styles.toolGroups}>
      {isShown('improve') && (
        <div className={styles.toolGroup} data-busy={isImproving || undefined}>
          <IconButton
            {...fitStepMark('improve')}
            icon={Sparkles}
            size="sm"
            label={improveLabel}
            aria-busy={isImproving}
            disabled={isImproving || !canImprove}
            onMouseDown={keepCaret}
            onClick={onImprove}
          />
        </div>
      )}
      <div className={styles.toolGroup}>
        <IconButton
          icon={Paperclip}
          size="sm"
          label={t('claudeCode.composer.attach')}
          onClick={onAttach}
        />
        {onSlash && isShown('slash') && (
          <IconButton
            {...fitStepMark('slash')}
            icon={Slash}
            size="sm"
            label={t('claudeCode.composer.slash')}
            disabled={!canSlash}
            onMouseDown={keepCaret}
            onClick={onSlash}
          />
        )}
      </div>
      {/* Третья группа, как в ACC: поиск по разговорам и сценарии. */}
      {(hasSearch || onScenarios) && (
        <div className={styles.toolGroup}>
          {hasSearch && (
            <IconButton
              {...fitStepMark('search')}
              icon={Search}
              size="sm"
              label={t('claudeCode.search.button')}
              onClick={onSearch}
            />
          )}
          {onScenarios && (
            <IconButton
              icon={ListOrdered}
              size="sm"
              label={t('claudeCode.scenarios.button')}
              onClick={onScenarios}
            />
          )}
        </div>
      )}
    </div>
  )
}
