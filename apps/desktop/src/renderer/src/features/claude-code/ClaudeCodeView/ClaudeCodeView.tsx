import type { SyntheticEvent } from 'react'
import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@amazing-ide/ui/EmptyState'

import { useClaudeCodeStore } from '../claude-code.store'
import { useProjectConversations } from '../claude.queries'
import { useGaugeCalm, usePanelZoom } from '../panel-look.hooks'
import { useProjectStrip } from '../panel-tabs.hooks'
import { useStatsActivity } from '../stats-activity.hooks'
import { CliMissing } from '../CliMissing/CliMissing'
import { ConversationPane } from '../ConversationPane/ConversationPane'
import { ConversationTabs } from '../ConversationTabs/ConversationTabs'
import { Garland } from '../Garland/Garland'
import { LoginGate } from '../LoginGate/LoginGate'
import { needsSignIn } from '../LoginGate/LoginGate.utils'
import { PanelTabBody } from '../PanelTabBody/PanelTabBody'
import { SearchWindow } from '../SearchWindow/SearchWindow'
import { SideMenu } from '../SideMenu/SideMenu'
import {
  usePanelKeys,
  usePanelFocus,
  useAnswerOnAction,
  useEnsureConversation,
} from './ClaudeCodeView.hooks'
import styles from './ClaudeCodeView.module.scss'
import { CloseWorkingDialog } from './parts/CloseWorkingDialog'
import { NoChats } from './parts/NoChats'

/**
 * GUI Claude Code в правой панели (зона 7, ADR 0009): вкладки разговоров активного
 * проекта, выбранный разговор (или вкладка панели - статистика, сценарии) и боковое меню поверх
 * них. Без проекта говорить не о чем,
 * без CLI - не с кем. Пока фокус здесь - клавиши панели (вкладки, ⌘W закрывает
 * вкладку, а не окно); закрыли последнюю вкладку - экран «Let's start».
 */
export const ClaudeCodeView = () => {
  const { t } = useTranslation()
  const { project, state, conversations, active } = useProjectConversations()
  const zoom = usePanelZoom()
  const emptied = useClaudeCodeStore((store) => Boolean(project && store.emptied[project.rootPath]))
  const closedCount = (project && state?.closedByProject[project.rootPath]?.length) ?? 0
  // Полоса целиком: разговоры и вкладки панели; выбранной может быть и статистика.
  const strip = useProjectStrip(project, state, conversations)
  const keys = usePanelKeys(project, active, closedCount, strip)
  const focus = usePanelFocus()
  const handleAction = useAnswerOnAction(active)
  const reportActivity = useStatsActivity(project?.id ?? null, strip.selectedId)

  useEnsureConversation(project, state, conversations.length)
  useGaugeCalm()

  if (!project) {
    return (
      <EmptyState
        icon={Sparkles}
        title={t('claudeCode.noProjectTitle')}
        description={t('claudeCode.noProjectText')}
      />
    )
  }

  if (state?.cli === 'missing') return <CliMissing />
  // Аккаунт в работе не вошёл - экран входа вместо панели (как в ACC).
  if (state && needsSignIn(state)) return <LoginGate accounts={state.accounts} />

  // Рука в панели - и свет вкладки гаснет, и минута идёт в статистику.
  const handlePanelAction = (event: SyntheticEvent) => {
    handleAction(event)
    reportActivity()
  }

  return (
    // Свой размер текста (Settings → Appearance) - масштабом поддерева панели, не окна.
    <div
      className={styles.claudeCodeView}
      // eslint-disable-next-line no-restricted-syntax -- масштаб - число из настроек
      style={zoom === undefined ? undefined : { zoom }}
      onFocus={focus.handleFocus}
      onBlur={focus.handleBlur}
      onKeyDown={keys.handleKeyDown}
      onKeyDownCapture={handlePanelAction}
      onPointerDownCapture={handlePanelAction}
      onWheelCapture={handlePanelAction}>
      <ConversationTabs
        project={project}
        conversations={conversations}
        items={strip.items}
        activeId={strip.selectedPanel?.id ?? active?.id ?? null}
      />
      {/* С 24 декабря по 3 января - гирлянда под шапкой (сама решает по календарю). */}
      <Garland />
      {strip.selectedPanel ? (
        <PanelTabBody project={project} tab={strip.selectedPanel} />
      ) : emptied && conversations.length === 0 ? (
        <NoChats project={project} />
      ) : (
        <ConversationPane key={active?.id ?? project.id} project={project} conversation={active} />
      )}
      <SideMenu project={project} conversation={active} />
      <SearchWindow project={project} conversation={active} />
      <CloseWorkingDialog
        conversation={keys.confirming}
        onConfirm={keys.handleConfirm}
        onCancel={keys.handleCancel}
      />
    </div>
  )
}
