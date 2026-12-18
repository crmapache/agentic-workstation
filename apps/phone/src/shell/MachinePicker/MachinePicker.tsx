import { useTranslation } from 'react-i18next'

import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import { ChipStrip } from '../ChipStrip/ChipStrip'
import { useMachines } from '../../state/remote.queries'

/**
 * Чей календарь или чьи задачи на экране, когда спарено несколько IDE: плашки машин полосой под
 * шапкой. Одна IDE - полосы нет вовсе.
 */
export const MachinePicker = ({
  agentId,
  onPick,
}: {
  agentId: string
  onPick: (agentId: string) => void
}) => {
  const { t } = useTranslation()
  const machines = (useMachines().data ?? []).filter((machine) => !machine.revoked)

  if (machines.length < 2) return null

  return (
    <ChipStrip label={t('machines.title')}>
      {machines.map((machine) => (
        <ToggleChip
          key={machine.agentId}
          size="touch"
          label={machine.label}
          pressed={machine.agentId === agentId}
          onChange={() => machine.agentId !== agentId && onPick(machine.agentId)}
        />
      ))}
    </ChipStrip>
  )
}
