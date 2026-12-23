import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { AiChoice } from '@shared/ide-prefs'
import { AI_CHAIN_MAX } from '@shared/ide-prefs'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'

import styles from '../SettingsDialog.module.scss'
import type { AiChainCardProps } from '../SettingsDialog.types'
import { nextFallback } from '../SettingsDialog.utils'
import { useProviders } from '../../../../state/providers.queries'
import { AiChoiceRow } from './AiChoiceRow'

/**
 * Карточка «кто делает эту работу» - цепочка провайдеров с моделью и усилием: основной, под ним
 * запасные по порядку. Не ответил один (лимит, нет CLI, ошибка) - спрашивается следующий. Одна у
 * работ с моделью по выбору: сообщение коммита (Git), сортировка задач (Tracker).
 */
export const AiChainCard = ({ title, primary, chain, onChange }: AiChainCardProps) => {
  const { t } = useTranslation()
  const providers = useProviders().data ?? []

  const handleChange = (index: number, choice: AiChoice) =>
    onChange(chain.map((one, at) => (at === index ? choice : one)))

  const handleRemove = (index: number) => onChange(chain.filter((_, at) => at !== index))

  const handleAdd = () => onChange([...chain, nextFallback(chain, providers)])

  return (
    <Card title={title}>
      <div className={styles.rows}>
        {chain.map((choice, index) => (
          <AiChoiceRow
            key={index}
            label={index === 0 ? primary : t('settings.aiChain.fallback', { index })}
            hint={
              index === 0 ? t('settings.aiChain.primaryHint') : t('settings.aiChain.fallbackHint')
            }
            choice={choice}
            providers={providers}
            onChange={(next) => handleChange(index, next)}
            onRemove={index === 0 ? undefined : () => handleRemove(index)}
          />
        ))}
      </div>
      <div className={styles.addFallback}>
        <Button
          variant="ghost"
          size="sm"
          icon={Plus}
          disabled={chain.length >= AI_CHAIN_MAX}
          onClick={handleAdd}>
          {t('settings.aiChain.addFallback')}
        </Button>
      </div>
    </Card>
  )
}
