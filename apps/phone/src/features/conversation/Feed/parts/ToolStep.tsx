import { checkedFileIn } from '@agentic-workstation/feed-rules/checked-file'
import type { FeedItemWire } from '@agentic-workstation/remote-protocol/wire-types'

import { text, fields } from '../Feed.utils'
import type { FleetReader } from '../../AgentRun/AgentRun.types'
import { CheckedFileItem } from './CheckedFileItem'
import { ToolItem } from './ToolItem'

/**
 * Вызов в ленте: строкой, а под ней - то, что он сделал для человека. Сейчас это файл, который ИИ
 * проверил для отправки людям (ADR 0302).
 */
export const ToolStep = ({
  item,
  steps,
  fleet,
}: {
  item: FeedItemWire
  steps: number
  fleet: FleetReader | undefined
}) => {
  const result = fields(item, 'result')
  const file = result && checkedFileIn(text(result, 'text'))

  return (
    <>
      <ToolItem item={item} steps={steps} fleet={fleet} />
      {file && <CheckedFileItem file={file} />}
    </>
  )
}
