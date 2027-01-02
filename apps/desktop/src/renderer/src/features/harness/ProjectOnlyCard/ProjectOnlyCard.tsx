import { Lock, CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Switch } from '@agentic-workstation/ui/Switch'

import { useProjectOnly } from './ProjectOnlyCard.hooks'
import styles from './ProjectOnlyCard.module.scss'
import type { ProjectOnlyCardProps } from './ProjectOnlyCard.types'
import { CodexHooks } from './parts/CodexHooks'
import { HarnessFileRow } from './parts/HarnessFileRow'

/**
 * «Только проектный харнес» (ADR 0319): переключатель, HARNESS.md проекта и его хуки Codex. Стоит
 * первой в виде Harness: от неё зависит, что из списка ниже вообще действует.
 */
export const ProjectOnlyCard = ({ state }: ProjectOnlyCardProps) => {
  const { t } = useTranslation()
  const { isBusy, isRefused, toggle, openFile } = useProjectOnly(state)
  const { only } = state

  if (!only) return null

  const { isOn, isBroken, origin, hasFile, codexHooks } = only

  return (
    <Card
      icon={Lock}
      title={t('harness.only.title')}
      description={origin ? t('harness.only.origin', { path: origin }) : undefined}
      help={
        <HelpButton
          label={t('harness.only.help.label')}
          title={t('harness.only.title')}
          text={t('harness.only.help.text')}
          closeLabel={t('common.close')}
        />
      }>
      <div className={styles.body}>
        <Switch
          label={t('harness.only.switch')}
          description={t(isOn ? 'harness.only.on' : 'harness.only.off')}
          checked={isOn}
          disabled={isBusy}
          onChange={toggle}
        />
        {isBroken && (
          <Notice tone="danger" icon={CircleAlert}>
            {t('harness.only.broken')}
          </Notice>
        )}
        {isRefused && (
          <Notice tone="warning" icon={CircleAlert}>
            {t('harness.only.refused')}
          </Notice>
        )}
        {isOn && hasFile && openFile && <HarnessFileRow onOpen={openFile} />}
        {isOn && codexHooks && codexHooks.length > 0 && (
          <CodexHooks hooks={codexHooks} scripts={state.hookScripts} />
        )}
      </div>
    </Card>
  )
}
