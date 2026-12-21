import { useState } from 'react'
import { Trash2, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  CalendarOptionsWire,
  CalendarSourceFormWire,
} from '@agentic-workstation/remote-protocol/planning-edit-wire-types'
import { Button } from '@agentic-workstation/ui/Button'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Section } from '@agentic-workstation/ui/Section'

import { useSourceForm } from '../SourceScreen.hooks'
import styles from '../SourceScreen.module.scss'
import { SOURCE_KINDS } from '../SourceScreen.types'
import { ConfirmDialog } from '../../../../shell/ConfirmDialog/ConfirmDialog'
import { OptionList } from '../../../../shell/OptionList/OptionList'
import { Screen } from '../../../../shell/Screen/Screen'
import { CommonFields } from './CommonFields'
import { KindFields } from './KindFields'

/**
 * Форма источника: вид (только у нового - сменить вид у готового значит завести другой), общее,
 * поля вида. У сохранённого - синк и удаление за «точно?». Чем ИИ читает и запасной путь по
 * экрану - за столом: строкой у ИИ-источника.
 */
export const SourceForm = ({
  agentId,
  source,
  options,
  sources,
  vault,
}: {
  agentId: string
  source: CalendarSourceFormWire | null
  options: CalendarOptionsWire
  sources: readonly CalendarSourceFormWire[]
  vault: boolean
}) => {
  const { t } = useTranslation()
  const screen = useSourceForm(agentId, source, options, sources)
  const { form } = screen
  const [isRemoving, setIsRemoving] = useState(false)
  const isAi = form.kind === 'ai-browser' || form.kind === 'ai-screen'

  return (
    <Screen
      title={source?.name ?? t('calendarSources.form.newTitle')}
      subtitle={t(`calendarSources.kinds.${form.kind}`)}
      agentId={agentId}
      footer={
        <Button
          size="touch"
          variant="primary"
          disabled={screen.problem !== null || screen.saving}
          onClick={() => void screen.handleSave()}>
          {t(source ? 'calendarSources.form.save' : 'calendarSources.form.add')}
        </Button>
      }>
      <div className={styles.form}>
        {!source && (
          <Section size="sm" title={t('calendarSources.form.kind')}>
            <OptionList
              label={t('calendarSources.form.kind')}
              options={SOURCE_KINDS.map((kind) => ({
                value: kind,
                label: t(`calendarSources.kinds.${kind}`),
                description: t(`calendarSources.kindNotes.${kind}`),
              }))}
              isSelected={(value) => value === form.kind}
              onSelect={screen.pickKind}
            />
          </Section>
        )}
        <CommonFields screen={screen} />
        <KindFields screen={screen} options={options} source={source} />
        {form.kind === 'ics' && !vault && (
          <Notice tone="warning">{t('errors.refusedBecause.vault-unavailable')}</Notice>
        )}
        {isAi && source && <p className={styles.note}>{t('calendarSources.form.aiKept')}</p>}
        {source && (
          <div className={styles.actions}>
            <Button
              size="touch"
              icon={RefreshCw}
              disabled={screen.syncing}
              onClick={screen.handleSync}>
              {t('calendarSources.form.sync')}
            </Button>
            <Button size="touch" variant="danger" icon={Trash2} onClick={() => setIsRemoving(true)}>
              {t('calendarSources.form.remove')}
            </Button>
          </div>
        )}
      </div>
      {source && (
        <ConfirmDialog
          open={isRemoving}
          title={t('calendarSources.form.removeTitle', { name: source.name })}
          text={t('calendarSources.form.removeText')}
          confirmLabel={t('calendarSources.form.remove')}
          onConfirm={() => void screen.handleRemove()}
          onClose={() => setIsRemoving(false)}
        />
      )}
    </Screen>
  )
}
