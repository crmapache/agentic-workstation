import { useTranslation } from 'react-i18next'

import type { TrackerBoardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import type { PickedFlow } from '../TrackerScreen.utils'
import { openInFlow } from '../TrackerScreen.utils'
import { ChipStrip } from '../../../../shell/ChipStrip/ChipStrip'

/**
 * Полосы над доской: проекты трекера (вкладки окна) - когда их больше одного, ниже - потоки
 * выбранного проекта с числом открытых карточек.
 */
export const FlowStrips = ({
  board,
  current,
  onPick,
}: {
  board: TrackerBoardWire
  current: PickedFlow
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
                const first = project.flows[0]

                if (project.id !== current.project.id && first) onPick(first.id)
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
