import { useTranslation } from 'react-i18next'

import type { TrackerBoardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import type { PickedFlow } from '../TrackerScreen.utils'
import { pickFlow, openInFlow } from '../TrackerScreen.utils'
import { ChipStrip } from '../../../../shell/ChipStrip/ChipStrip'

/**
 * Полосы над доской: листы (вкладки окна) - когда их больше одного, ниже - недели недельного листа
 * с числом открытых карточек (ADR 0289); у канбана частей нет - нет и полосы.
 */
export const FlowStrips = ({
  board,
  current,
  today,
  onPick,
}: {
  board: TrackerBoardWire
  current: PickedFlow
  /** День телефона: у недельного листа открывается его неделя, а не самая старая. */
  today: string
  onPick: (flowId: string) => void
}) => {
  const { t } = useTranslation()

  return (
    <>
      {board.projects.length > 1 && (
        <ChipStrip label={t('tracker.projects')}>
          {board.projects.map((project) => (
            <ToggleChip
              key={project.id}
              size="touch"
              label={project.title}
              pressed={project.id === current.project.id}
              onChange={() => {
                const flow = pickFlow({ ...board, projects: [project] }, today, undefined)?.flow

                if (project.id !== current.project.id && flow) onPick(flow.id)
              }}
            />
          ))}
        </ChipStrip>
      )}
      {current.project.flows.length > 1 && (
        <ChipStrip label={t('tracker.flows')}>
          {current.project.flows.map((flow) => (
            <ToggleChip
              key={flow.id}
              size="touch"
              label={t('tracker.flowChip', { title: flow.title, count: openInFlow(flow) })}
              pressed={flow.id === current.flow.id}
              onChange={() => onPick(flow.id)}
            />
          ))}
        </ChipStrip>
      )}
    </>
  )
}
