import { useState } from 'react'
import { Shapes } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Modal } from '@agentic-workstation/ui/Modal'
import { TextArea } from '@agentic-workstation/ui/TextArea'
import type { Palette } from '@agentic-workstation/artifact-kit/schema/plain'

import { paletteName } from '../artifacts.utils'
import { PalettePicker } from '../PalettePicker/PalettePicker'
import { artifactActions } from '../../../state/artifacts.queries'
import { useActiveProject } from '../../../state/workspace.queries'
import styles from './NewArtifactModal.module.scss'
import type { NewArtifactModalProps } from './NewArtifactModal.types'

/**
 * Попросить страницу без чата. Окно закрывается сразу: пишет служебный ИИ в фоне (ADR 0213), на полке
 * стоит плитка с отменой, готовая страница встаёт на её место.
 */
export const NewArtifactModal = ({ onClose }: NewArtifactModalProps) => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const [wish, setWish] = useState('')
  const [palette, setPalette] = useState<Palette>('lavender')
  const isEmpty = wish.trim() === ''

  const handleCreate = () => {
    void artifactActions.write({
      wish: wish.trim(),
      palette,
      projectPath: project?.rootPath ?? null,
    })
    onClose()
  }

  return (
    <Modal
      open
      icon={Shapes}
      title={t('artifacts.new.title')}
      description={project ? t('artifacts.new.about', { project: project.name }) : undefined}
      closeLabel={t('common.close')}
      onClose={onClose}
      footer={
        <Button variant="primary" disabled={isEmpty} onClick={handleCreate}>
          {t('artifacts.new.create')}
        </Button>
      }>
      <TextArea
        label={t('artifacts.new.wish')}
        placeholder={t('artifacts.new.placeholder')}
        value={wish}
        data-autofocus
        onChange={setWish}
      />
      <div className={styles.color}>
        <span>{t('artifacts.color')}</span>
        <PalettePicker value={palette} onPick={setPalette} />
        <b className={styles.name}>{paletteName(palette)}</b>
      </div>
    </Modal>
  )
}
