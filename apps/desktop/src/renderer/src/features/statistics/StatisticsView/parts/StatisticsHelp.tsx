import { HelpButton } from '@agentic-workstation/ui/HelpButton'

import { useStatisticsHelp } from '../StatisticsView.hooks'
import type { StatisticsHelpProps } from '../StatisticsView.types'

/** «?» у шапки раздела статистики: что считается и откуда - окном, а не абзацем. */
export const StatisticsHelp = ({ topic }: StatisticsHelpProps) => {
  const help = useStatisticsHelp(topic)

  return <HelpButton {...help} />
}
