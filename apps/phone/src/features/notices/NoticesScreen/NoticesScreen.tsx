import { BellOff, BellRing, WandSparkles, AlarmClockPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Notice } from '@agentic-workstation/ui/Notice'

import { CLOSED_ROWS } from '../notices.constants'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { MachinePicker } from '../../../shell/MachinePicker/MachinePicker'
import { Screen } from '../../../shell/Screen/Screen'
import { TabBar } from '../../../shell/TabBar/TabBar'
import { useNoticesScreen } from './NoticesScreen.hooks'
import { NoticeSection } from './parts/NoticeSection'
import { TidyNotice } from './parts/TidyNotice'

/**
 * Уведомления IDE - вкладка телефона (ADR 0245): что ждёт человека в ленте машины, новые первыми,
 * и недавно закрытые ниже. Уведомление открывается своим экраном - там его суть и кнопки. «Clean up»
 * у открытых - уборка ИИ (ADR 0290).
 */
export const NoticesScreen = ({ route }: { route: RouteOf<'notices'> }) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const screen = useNoticesScreen(route)
  const { inbox, tidy, agentId, sections } = screen
  const data = inbox.data

  return (
    <Screen
      title={t('notices.title')}
      subtitle={
        data
          ? screen.waiting > 0
            ? t('notices.waiting', { count: screen.waiting })
            : t('notices.none')
          : screen.machine
      }
      back={false}
      agentId={agentId}
      actions={
        screen.canRemind && (
          <IconButton
            icon={AlarmClockPlus}
            size="touch"
            label={t('notices.newReminder')}
            onClick={screen.handleRemind}
          />
        )
      }
      banner={
        <MachinePicker
          agentId={agentId}
          onPick={(other) => navigate({ name: 'notices', agentId: other }, { replace: true })}
        />
      }
      tabs={<TabBar current="notices" agentId={agentId} />}>
      {!screen.supported && (
        <EmptyState
          icon={BellOff}
          title={t('notices.oldIde.title')}
          description={t('notices.oldIde.description')}
        />
      )}
      {screen.supported && !data && !inbox.isError && (
        <LinkWait agentId={agentId} label={t('notices.loading')} />
      )}
      {inbox.isError && !data && (
        <LoadFailed error={inbox.error} onRetry={() => void inbox.refetch()} />
      )}
      {tidy?.now && (
        <TidyNotice
          tidy={tidy.now}
          busy={screen.tidying}
          onStart={screen.handleTidy}
          onDrop={screen.handleDropTidy}
          onUndo={screen.handleUndoTidy}
        />
      )}
      {data?.cut && <Notice tone="warning">{t('notices.cut')}</Notice>}
      {data && data.items.length === 0 && (
        <EmptyState
          icon={BellRing}
          title={t('notices.empty.title')}
          description={t('notices.empty.description')}
        />
      )}
      {data && (
        <>
          <NoticeSection
            title={t('notices.open')}
            actions={
              tidy && (
                <Button
                  size="touch"
                  variant="ghost"
                  icon={WandSparkles}
                  data-align-ignore="кнопка раздела у другого края шапки: крупнее его подписи и стоит с ней по середине заглавных, а не по базовой линии (ADR 0184)"
                  disabled={!tidy.can || screen.tidying || tidy.now?.state === 'working'}
                  onClick={screen.handleTidy}>
                  {t('notices.tidy.start')}
                </Button>
              )
            }
            items={sections.open}
            now={screen.now}
            offset={screen.offset}
            onOpen={screen.handleOpen}
          />
          <NoticeSection
            title={t('notices.scheduled')}
            items={screen.scheduled}
            now={screen.now}
            offset={screen.offset}
            onOpen={screen.handleOpen}
          />
          <NoticeSection
            title={t('notices.closed')}
            items={sections.closed}
            folded={CLOSED_ROWS}
            now={screen.now}
            offset={screen.offset}
            onOpen={screen.handleOpen}
          />
          {screen.canClear && (
            <Button
              size="touch"
              variant="ghost"
              disabled={screen.clearing}
              onClick={screen.handleClear}>
              {t('notices.clearClosed')}
            </Button>
          )}
        </>
      )}
    </Screen>
  )
}
