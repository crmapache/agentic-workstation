import { ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'

import { HOOK_TONES } from '../ProjectOnlyCard.constants'
import styles from '../ProjectOnlyCard.module.scss'
import type { CodexHooksProps } from '../ProjectOnlyCard.types'

/**
 * Хуки Codex из проекта. Codex запускает только одобренные и только в том виде, в каком их
 * одобрили: команда поменялась - хук снова ждёт человека.
 */
export const CodexHooks = ({ hooks, isBusy, onApprove }: CodexHooksProps) => {
  const { t } = useTranslation()
  const waiting = hooks.filter((hook) => hook.state !== 'approved')

  return (
    <section className={styles.block}>
      <div className={styles.row}>
        <span className={styles.name}>{t('harness.only.hooks.title')}</span>
        {waiting.length > 0 && (
          <span className={styles.note}>
            {t('harness.only.hooks.waiting', { count: waiting.length })}
          </span>
        )}
        {waiting.length > 0 && (
          <span className={styles.actions}>
            <Button
              size="sm"
              icon={ShieldCheck}
              disabled={isBusy}
              onClick={() => onApprove(waiting.map((hook) => hook.hash))}>
              {t('harness.only.hooks.approve')}
            </Button>
          </span>
        )}
      </div>
      {hooks.map((hook) => (
        <div key={hook.key} className={styles.hook}>
          <Badge variant="soft" tone={HOOK_TONES[hook.state]}>
            {t(`harness.only.hooks.state.${hook.state}`)}
          </Badge>
          <span className={styles.event}>
            {[hook.event, hook.matcher].filter(Boolean).join(' · ')}
          </span>
          <code className={styles.command}>{hook.command}</code>
        </div>
      ))}
    </section>
  )
}
