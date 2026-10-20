import { CircleHelp } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { IconButton } from '@amazing-ide/ui/IconButton'

import styles from '../ScenariosHub.module.scss'
import type { HubHeaderProps } from '../ScenariosHub.types'
import { useScenariosStore } from '../../scenarios.store'

/**
 * Шапка хаба: имя, что это в полстроки, «New scenario» и «?». Что такое сценарий - за вопросом,
 * а не поперёк экрана: это читают один раз, при первой встрече со словом.
 */
export const HubHeader = ({ project, canShare }: HubHeaderProps) => {
  const { t } = useTranslation()
  const updateHub = useScenariosStore((store) => store.updateHub)

  // Полка нового сценария живёт дольше формы: закрыл посреди описания - выбор остался.
  const handleCreate = () =>
    updateHub(project.rootPath, (hub) => ({
      over: { kind: 'new' },
      newScope: canShare ? hub.newScope : 'user',
    }))
  const handleHelp = () => updateHub(project.rootPath, () => ({ over: { kind: 'help' } }))

  return (
    <div className={styles.head}>
      <div className={styles.titles}>
        <span className={styles.title}>{t('claudeCode.scenarios.hub.title')}</span>
        <span className={styles.hint}>{t('claudeCode.scenarios.hub.hint')}</span>
      </div>
      <Button variant="primary" size="sm" onClick={handleCreate}>
        {t('claudeCode.scenarios.hub.create')}
      </Button>
      <IconButton
        icon={CircleHelp}
        size="sm"
        label={t('claudeCode.scenarios.hub.help')}
        onClick={handleHelp}
      />
    </div>
  )
}
