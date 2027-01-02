import { X, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { PermitAnswerProps } from '../Capsule.types'

/**
 * Ответ на просьбу об экране (ADR 0322): начать или не сейчас. В сжатой капсуле - значками: слова
 * человек уже прочёл, пока она стояла во весь рост.
 */
export const PermitAnswer = ({ compact, onAnswer }: PermitAnswerProps) => {
  const { t } = useTranslation()
  const start = t('computer.capsule.permit.start')
  const notNow = t('computer.capsule.permit.notNow')

  const handleStart = () => onAnswer('start')

  const handleNotNow = () => onAnswer('notNow')

  return compact ? (
    <>
      <IconButton icon={Play} label={start} onClick={handleStart} />
      <IconButton icon={X} label={notNow} onClick={handleNotNow} />
    </>
  ) : (
    <>
      <Button variant="primary" size="sm" onClick={handleStart}>
        {start}
      </Button>
      <Button variant="ghost" size="sm" onClick={handleNotNow}>
        {notNow}
      </Button>
    </>
  )
}
