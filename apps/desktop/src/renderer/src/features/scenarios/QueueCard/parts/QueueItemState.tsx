import type { QueueItemStateProps } from '../QueueCard.types'
import { ScenarioStatePill } from '../../ScenarioStatePill/ScenarioStatePill'

/**
 * Состояние строки меткой кеглем имени рядом (sm), а не мельче: подписи строки - на одной линии.
 * Пометка и пропущенная - «Skipped» сразу (очередь пройдёт мимо), идущая
 * - состоянием её прогона (на лимите - своим словом), ждущая - «Not yet», прошедшая - чем кончилась.
 */
export const QueueItemState = ({ item, run }: QueueItemStateProps) => {
  if (item.placeholder || item.state === 'skipped')
    return <ScenarioStatePill of="step" state="skipped" size="sm" />
  if (item.state === 'running')
    return (
      <ScenarioStatePill
        of="run"
        state={run?.state ?? 'starting'}
        limited={(run?.limit ?? null) !== null}
        size="sm"
      />
    )
  if (item.state === 'waiting') return <ScenarioStatePill of="step" state="waiting" size="sm" />

  return <ScenarioStatePill of="run" state={item.state} size="sm" />
}
