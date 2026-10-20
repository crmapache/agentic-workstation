import { useState } from 'react'
import { Plus, GitFork } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ClaudeState } from '@shared/claude'

import { IconButton } from '@amazing-ide/ui/IconButton'

import { useClaudeActions } from '../claude-actions.hooks'
import { useClaudeCodeStore } from '../claude-code.store'
import { keyLine } from '../panel-keys.utils'
import { stripIdsOf } from '../panel-tabs.utils'
import { usePanelTabActions } from '../stats.queries'
import { useResting, useAnswerOnOpen } from '../tab-calls.hooks'
import { PanelMenu } from '../PanelMenu/PanelMenu'
import { CALLS_REST_AFTER_MS } from './ConversationTabs.constants'
import { useTabDrag } from './ConversationTabs.hooks'
import styles from './ConversationTabs.module.scss'
import type { ConversationTabsProps } from './ConversationTabs.types'
import { ConversationTab } from './parts/ConversationTab'
import { PanelStripTab } from './parts/PanelStripTab'
import { RemoteWatchers } from './parts/RemoteWatchers'
import { TabContextMenu } from './parts/TabContextMenu'

/**
 * Шапка панели, как в ACC: полоса вкладок разговоров в несколько рядов (группа - разговор
 * и его форки - подряд и одним цветом), справа четыре кнопки IDE - форк выбранного,
 * новый разговор, история, меню. Ветка и PR - в шапке окна, а не здесь: ветка там уже
 * есть, второй раз она не нужна. Вкладки переставляются рукой, порядок
 * хранит главный процесс. Вкладки панели, которые не разговор (статистика), стоят в той же
 * полосе своими группами из одной вкладки.
 */
export const ConversationTabs = ({
  project,
  conversations,
  items,
  activeId,
}: ConversationTabsProps) => {
  const { t } = useTranslation()
  const { newConversation, fork, moveTab } = useClaudeActions()
  const { moveStripUnit } = usePanelTabActions()
  const calls = useClaudeCodeStore((store) => store.calls)
  // Группа несётся через полосу целиком (с вкладками панели), форк - внутри своей группы.
  const idsOf = (state: ClaudeState | null) =>
    state && stripIdsOf(state.conversations, state.panelTabs, project.rootPath)
  const { stripRef, register, view, onPress, wasDragged } = useTabDrag(items, {
    moveGroup: (unit, before) => moveStripUnit(project.id, unit, before).then(idsOf),
    moveTab: (id, before) => moveTab(id, before).then(idsOf),
  })
  const [menu, setMenu] = useState<{ id: string; anchor: HTMLElement } | null>(null)
  const lit = conversations.flatMap((conversation) => calls[conversation.id] ?? [])
  const calm = useResting(
    CALLS_REST_AFTER_MS,
    Math.max(0, ...lit.map((call) => call.at)),
    lit.length > 0,
  )

  useAnswerOnOpen(activeId)

  const active = conversations.find((conversation) => conversation.id === activeId)
  const canFork = Boolean(active && (active.title || active.fork))
  const groupSizes = new Map<string, number>()

  for (const { groupId } of conversations)
    groupSizes.set(groupId, (groupSizes.get(groupId) ?? 0) + 1)

  const handleNew = () => void newConversation(project.id)

  const handleFork = () => {
    if (active) void fork(active.id, null)
  }

  const handleMenu = (id: string, anchor: HTMLElement) => setMenu({ id, anchor })

  const handleMenuClosed = () => setMenu(null)

  return (
    <div className={styles.conversationTabs} data-tab-strip>
      {items.length > 0 ? (
        <div
          ref={stripRef}
          role="tablist"
          aria-label={t('claudeCode.tabsLabel')}
          className={styles.tabList}
          // eslint-disable-next-line no-restricted-syntax -- полоса подрастает на ряд, который добавит отпускание
          style={view.reach ? { minHeight: view.reach } : undefined}>
          {items.map((item, index) =>
            item.kind === 'panel' ? (
              <PanelStripTab
                key={item.id}
                tab={item.tab}
                projectId={project.id}
                isActive={item.id === activeId}
                startsGroup
                dragView={view}
                register={register}
                onPress={onPress}
                wasDragged={wasDragged}
              />
            ) : (
              <ConversationTab
                key={item.id}
                conversation={item.conversation}
                isActive={item.id === activeId}
                startsGroup={items[index - 1]?.groupId !== item.groupId}
                groupSize={groupSizes.get(item.groupId) ?? 1}
                call={calls[item.id]?.tone ?? null}
                calm={calm}
                dragView={view}
                register={register}
                onPress={onPress}
                onMenu={handleMenu}
                wasDragged={wasDragged}
              />
            ),
          )}
        </div>
      ) : (
        <div className={styles.heading}>{t('claudeCode.title')}</div>
      )}
      <RemoteWatchers projectPath={project.rootPath} />
      <div className={styles.actions}>
        <IconButton
          icon={GitFork}
          label={canFork ? t('claudeCode.forkChat') : t('claudeCode.forkNothing')}
          disabled={!canFork}
          onClick={handleFork}
        />
        <IconButton
          icon={Plus}
          label={t('claudeCode.tabs.newChat', { key: keyLine('newTab') })}
          onClick={handleNew}
        />
        <PanelMenu />
      </div>
      <TabContextMenu
        conversation={conversations.find((conversation) => conversation.id === menu?.id) ?? null}
        anchor={menu?.anchor ?? null}
        onClose={handleMenuClosed}
      />
    </div>
  )
}
