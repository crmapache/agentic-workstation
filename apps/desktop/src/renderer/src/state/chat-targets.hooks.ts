import type { DraftChip } from '@shared/message-draft'
import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import { useBarArrangement } from './bar-buttons.store'
import { shownIds } from './bar-buttons.utils'
import { useChatHandoffStore } from './chat-handoff.store'
import { isMissing, openedProvider } from './chat-targets.utils'
import { PROVIDER_VIEW_OF, PROVIDER_VIEW_IDS } from './layout.constants'
import { useLayoutStore } from './layout.store'
import { useProviders } from './providers.queries'
import { useActiveProject } from './workspace.queries'

/** Чат провайдера, куда можно передать работу: не установлен - пункт виден, но погашен. */
export type ChatTarget = { provider: ProviderId; missing: boolean }

/**
 * Куда передать работу в новый чат ИИ («Implement» у карточки трекера, «Ask AI» у накладки
 * звонков, «в новый чат» у уведомления): провайдеры, чьи кнопки стоят на правой полосе, в её
 * порядке - спрятанную кнопку человек убрал как ненужную. Передача кладёт чип в новый разговор
 * выбранного провайдера и показывает его панель; отправляет человек. Проекта нет - передавать
 * некуда (null).
 *
 * opened - чья панель открыта сбоку: кнопка «в чат» отдаёт работу сразу туда, а меню с выбором
 * показывает, только когда открытой нет (ADR 0271, chatTriggerProps).
 *
 * openProject - предмет чужого проекта (ADR 0256): работа по нему идёт там, с его правилами и
 * коннекторами. Он открывает проект вкладкой и отдаёт его id; null - открыть нечего, чат
 * остаётся в активном. Без него чат всегда в активном проекте.
 */
export const useChatTargets = (openProject?: () => Promise<string | null>) => {
  const project = useActiveProject()
  const { data: providers = [] } = useProviders()
  const arrangement = useBarArrangement('provider')
  const showProviderView = useLayoutStore((state) => state.showProviderView)
  // Только вид, а не вся панель: хук стоит у каждой карточки доски, и ширина, которую тянут, её
  // не касается.
  const openedView = useLayoutStore(({ provider }) =>
    provider.isOpen ? provider.activeViewId : null,
  )
  const shown = shownIds(PROVIDER_VIEW_IDS, arrangement, 'top')
  const order = (id: ProviderId) => shown.indexOf(PROVIDER_VIEW_OF[id])
  const targets: ChatTarget[] = PROVIDER_IDS.filter((id) => order(id) >= 0)
    .sort((a, b) => order(a) - order(b))
    // Список ещё не пришёл - пункт доступен: отказ, если он будет, скажет сама панель.
    .map((id) => ({ provider: id, missing: isMissing(providers, id) }))
  const opened = project ? openedProvider(openedView, providers) : null

  const hand = project
    ? (provider: ProviderId, chip: DraftChip) => {
        // Панель показывается уже после перехода: раскладка окна своя у каждого проекта.
        const land = (projectId: string) => {
          useChatHandoffStore.getState().hand({ projectId, provider, chip, fresh: true })
          showProviderView(PROVIDER_VIEW_OF[provider])
        }

        if (openProject) void openProject().then((opened) => land(opened ?? project.id))
        else land(project.id)
      }
    : null

  return { targets, opened, hand }
}
