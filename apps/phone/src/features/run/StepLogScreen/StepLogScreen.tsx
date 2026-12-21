import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { LogFeed } from '../LogFeed/LogFeed'
import type { RouteOf } from '../../../lib/route.types'
import { Screen } from '../../../shell/Screen/Screen'
import { useStepLogScreen } from './StepLogScreen.hooks'

/**
 * Журнал шага прогона или его головы - разговор карточки той же лентой, что разговор, только
 * для чтения. Живьём он не обновляется - «обновить» в шапке.
 */
export const StepLogScreen = ({ route }: { route: RouteOf<'stepLog'> }) => {
  const { t } = useTranslation()
  const { log, feed, title, scenarioName, handleRefresh } = useStepLogScreen(route)

  return (
    <Screen
      title={title}
      subtitle={scenarioName}
      agentId={route.agentId}
      actions={
        <IconButton
          icon={RefreshCw}
          size="touch"
          label={t('stepLog.refresh')}
          disabled={log.isFetching}
          onClick={handleRefresh}
        />
      }
      bodyRef={feed.bodyRef}>
      <LogFeed
        agentId={route.agentId}
        log={log}
        feed={feed}
        loadingLabel={t('stepLog.loading')}
        emptyLabel={t('stepLog.none')}
      />
    </Screen>
  )
}
