import { Plus, KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'

import { useSecrets } from '../vault.queries'
import { useVaultStore } from '../vault.store'
import { useCloudButton } from '../../../state/cloud-button.context'
import { useActiveProject } from '../../../state/workspace.queries'
import styles from './VaultView.module.scss'
import { VaultBody } from './parts/VaultBody'
import { VaultModals } from './parts/VaultModals'

/**
 * Хранилище секретов (ADR 0168) - вид середины окна: логины, заметки и ключи API открытого
 * проекта и общие на все проекты, по папкам (ADR 0169). Значок облака в шапке - синхронизация и
 * ключ аккаунта, тот же, что у трекера. Значений здесь нет: их открывает «глаз» в окне записи, а ИИ
 * пользуется записями ссылкой, не видя их. Всё состояние - у главного процесса.
 */
export const VaultView = () => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const cloudButton = useCloudButton()
  const { data: view } = useSecrets(project)
  const openNew = useVaultStore((store) => store.openNew)
  const canCreate = view?.available === true

  const handleCreate = () => {
    if (view) openNew(view.projectPath)
  }

  return (
    <div className={styles.view}>
      <PageHeader
        icon={KeyRound}
        title={t('vault.title')}
        help={
          <HelpButton
            label={t('vault.help.label')}
            title={t('vault.help.title')}
            text={t('vault.help.text')}
            closeLabel={t('common.close')}
          />
        }
        actions={
          <div className={styles.actions}>
            {cloudButton}
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              disabled={!canCreate}
              onClick={handleCreate}>
              {t('vault.newEntry')}
            </Button>
          </div>
        }
      />
      <div className={styles.scroller}>
        <div className={styles.page}>
          {view && <VaultBody view={view} onCreate={handleCreate} />}
        </div>
      </div>
      {view && <VaultModals view={view} />}
    </div>
  )
}
