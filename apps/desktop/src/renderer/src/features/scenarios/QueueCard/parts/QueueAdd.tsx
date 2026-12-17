import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import styles from '../QueueCard.module.scss'
import type { QueueAddProps } from '../QueueCard.types'
import { useScenariosStore } from '../../scenarios.store'

/**
 * Добавить сценарий в конец очереди - под списком, куда он и встанет. Можно всегда: очередь
 * набивают, пока она работает. Кнопки идущего и вставшего живут в их раскрытой строке (QueueFocus).
 */
export const QueueAdd = ({ queueId }: QueueAddProps) => {
  const { t } = useTranslation()
  const open = useScenariosStore((state) => state.open)

  const handleAdd = () => open({ kind: 'launch', queueId })

  return (
    <div className={styles.add}>
      <Button size="sm" icon={Plus} onClick={handleAdd}>
        {t('scenarios.queues.controls.add')}
      </Button>
    </div>
  )
}
