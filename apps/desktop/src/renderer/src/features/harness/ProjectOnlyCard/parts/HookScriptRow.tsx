import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { useEllipsis } from '@agentic-workstation/ui/ClosableTab.hooks'
import { CodeSnippet } from '@agentic-workstation/ui/CodeSnippet'
import { Disclosure } from '@agentic-workstation/ui/Disclosure'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { useHookFold } from '../ProjectOnlyCard.hooks'
import styles from '../ProjectOnlyCard.module.scss'
import type { HookScriptRowProps } from '../ProjectOnlyCard.types'
import { whenLabel } from '../ProjectOnlyCard.utils'
import { HookMoments } from './HookMoments'

/**
 * Скрипт хуков строкой: что он делает (карточка ИИ), файл и когда срабатывает. Раскрытый - все его
 * события и команда, одна на скрипт. Без карточки первым стоит само имя файла.
 */
export const HookScriptRow = ({ row }: HookScriptRowProps) => {
  const { t } = useTranslation()
  const { expanded, toggle } = useHookFold(row.command)
  const { command, name, title, hooks } = row
  const main = title ?? name
  const { textRef, isCut } = useEllipsis(main, true)

  return (
    <div>
      <Disclosure expanded={expanded} onClick={toggle}>
        <span className={styles.script} data-case={letterCase(main)}>
          <Tooltip label={main} disabled={!isCut}>
            <span
              ref={textRef}
              className={title ? styles.scriptTitle : styles.scriptName}
              data-case={letterCase(main)}>
              {main}
            </span>
          </Tooltip>
          <span
            className={styles.scriptFile}
            data-align-ignore="имя файла - на базовой линии названия, главной подписи строки (ADR 0184)">
            {title && name}
          </span>
          <span className={styles.scriptWhen}>{!expanded && whenLabel(hooks, t)}</span>
        </span>
      </Disclosure>
      {expanded && (
        <div className={styles.scriptBody}>
          <HookMoments hooks={hooks} />
          <CodeSnippet
            code={command}
            copyLabel={t('harness.only.hooks.copy')}
            copiedLabel={t('harness.only.hooks.copied')}
          />
        </div>
      )}
    </div>
  )
}
