import { HelpButton } from '@agentic-workstation/ui/HelpButton'

import { useConnectorsHelp } from '../ConnectorsView.hooks'
import type { ConnectorsHelpProps } from '../ConnectorsView.types'

/** «?» у заголовка раздела вида Connectors: пояснение окном, а не абзацем. */
export const ConnectorsHelp = ({ topic }: ConnectorsHelpProps) => {
  const help = useConnectorsHelp(topic)

  return <HelpButton {...help} />
}
