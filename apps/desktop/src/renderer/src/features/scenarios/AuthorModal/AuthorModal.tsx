import { WandSparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Modal } from '@agentic-workstation/ui/Modal'
import { TextArea } from '@agentic-workstation/ui/TextArea'

import { useWritingFailureText } from '../scenario-writings.hooks'
import { ScenarioAlert } from '../ScenarioAlert/ScenarioAlert'
import { useScenarioShelves } from '../../../state/scenarios.queries'
import { useScenarioDraft } from './AuthorModal.hooks'
import styles from './AuthorModal.module.scss'
import type { AuthorModalProps } from './AuthorModal.types'
import { ChoiceRows } from './parts/ChoiceRows'

/**
 * Новый сценарий начинается с фразы (NewScenarioForm в ACC): описать круг работ может кто
 * угодно, а заполнить этапы с карточками и слотами - почти никто. Рядом «соберу сам» - пустой
 * редактор. «Write it for me» закрывает окно: ИИ пишет в фоне, над полками стоит плашка с
 * отменой, а написанное встаёт на выбранную полку само (ADR 0213).
 */
export const AuthorModal = ({ project, seed }: AuthorModalProps) => {
  const { t } = useTranslation()
  const failureText = useWritingFailureText()
  // Пока полки не пришли, проектную не запрещаем: отказ, если что, скажет главный процесс.
  const canShare = useScenarioShelves(project.id).data?.canShare ?? true
  const draft = useScenarioDraft(project.id, canShare, seed)
  const shelves = [
    {
      id: 'project' as const,
      label: t('scenarios.author.inRepository'),
      note: canShare ? t('scenarios.author.inRepositoryNote') : t('scenarios.author.noRepository'),
      disabled: !canShare,
    },
    {
      id: 'user' as const,
      label: t('scenarios.author.everyProject'),
      note: t('scenarios.author.everyProjectNote'),
    },
  ]

  return (
    <Modal
      open
      icon={WandSparkles}
      title={t('scenarios.author.title')}
      description={t('scenarios.author.description')}
      headerActions={
        <HelpButton
          label={t('scenarios.author.help.label')}
          title={t('scenarios.author.title')}
          text={t('scenarios.author.help.text')}
          closeLabel={t('common.close')}
        />
      }
      footer={
        <div className={styles.footer}>
          <Button variant="ghost" onClick={draft.byHand}>
            {t('scenarios.author.byHand')}
          </Button>
          <Button variant="primary" disabled={!draft.canWrite} onClick={draft.write}>
            {t('scenarios.author.write')}
          </Button>
        </div>
      }
      closeLabel={t('common.close')}
      onClose={draft.leave}>
      <div className={styles.body}>
        {/* Enter здесь - перевод строки: круг работ описывают абзацами, отправляет кнопка. */}
        <TextArea
          label={t('scenarios.author.what')}
          value={draft.form.description}
          placeholder={t('scenarios.author.placeholder')}
          spellCheck={false}
          data-autofocus
          onChange={draft.describe}
        />
        {draft.failure && (
          <ScenarioAlert tone="danger" alert>
            {failureText(draft.failure)}
          </ScenarioAlert>
        )}
        <ChoiceRows
          label={t('scenarios.author.keptIn')}
          items={shelves}
          value={draft.scope}
          onChange={draft.choose}
        />
      </div>
    </Modal>
  )
}
