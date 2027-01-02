import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../ProjectOnlyCard.module.scss'
import type { CodexHooksProps } from '../ProjectOnlyCard.types'
import { hookRows } from '../ProjectOnlyCard.utils'
import { HookScriptRow } from './HookScriptRow'

/**
 * Хуки Codex из проекта строками по скриптам (ADR 0320): что каждый делает и когда срабатывает.
 * Одобрять их не нужно - они работают сразу, как у Claude Code (ADR 0321).
 */
export const CodexHooks = ({ hooks, scripts }: CodexHooksProps) => {
  const { t } = useTranslation()

  return (
    <section className={styles.block}>
      <div className={styles.row}>
        <span className={styles.name}>{t('harness.only.hooks.title')}</span>
        <Badge variant="soft">{hooks.length}</Badge>
      </div>
      <div className={styles.scripts}>
        {hookRows(hooks, scripts).map((row) => (
          <HookScriptRow key={row.command} row={row} />
        ))}
      </div>
    </section>
  )
}
