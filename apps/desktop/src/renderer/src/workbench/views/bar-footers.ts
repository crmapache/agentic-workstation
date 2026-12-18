import { Settings, SquareTerminal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { BarAction } from '../ActivityBar/ActivityBar.types'
import { shortcutLabel } from '../../lib/keys'
import { useArrangement, useLayoutStore } from '../../state/layout.store'
import { useUpdateStatus } from '../../state/updates.queries'
import { updateOfferOf, updateMarkTone } from '../../state/updates.utils'
import { useSettingsStore } from '../../features/settings/settings.store'
import { MAIN_VIEWS, FOOTER_MAIN_VIEW_ID } from './main-views'

/**
 * Кнопки низа полос - действия, а не виды своей полосы. Левая: статистика и под ней настройки
 * IDE; статистика - вид середины окна, но её смотрят изредка, поэтому её кнопка здесь, а не среди
 * рабочих видов середины, и нажатие то же, что в той полосе. Ждёт новая версия IDE - на
 * шестерёнке точка, и нажатие открывает сразу Updates (ADR 0239). Правая: терминал под панелью
 * провайдера (ADR 0037). Их, как и виды, переставляют и прячут (ADR 0112).
 */
export const useBarFooters = (
  toggleTerminal: () => void,
): { side: BarAction[]; provider: BarAction[] } => {
  const { t } = useTranslation()
  const activeMainView = useLayoutStore((state) => state.main.activeViewId)
  const selectMainView = useLayoutStore((state) => state.selectMainView)
  const isTerminalOpen = useLayoutStore((state) => state.terminal.isOpen)
  const { isMainShown } = useArrangement()
  const isSettingsOpen = useSettingsStore((state) => state.isOpen)
  const openSettings = useSettingsStore((state) => state.open)
  const openSettingsSection = useSettingsStore((state) => state.openSection)
  const update = updateOfferOf(useUpdateStatus().data)
  const statistics = MAIN_VIEWS.find((view) => view.id === FOOTER_MAIN_VIEW_ID)

  return {
    side: [
      ...(statistics
        ? [
            {
              id: statistics.id,
              icon: statistics.icon,
              name: t(statistics.labelKey),
              active: isMainShown && activeMainView === statistics.id,
              onClick: () => selectMainView(statistics.id),
            },
          ]
        : []),
      {
        id: 'settings',
        icon: Settings,
        name: t('settings.title'),
        hint: t('settings.open', { key: shortcutLabel('⌘,') }),
        mark: update
          ? {
              tone: updateMarkTone(update),
              label: t(`activityBar.settings.${update.kind}`, { version: update.version }),
            }
          : undefined,
        active: isSettingsOpen,
        // Нажатие не передаёт событие в стор: open без раздела помнит последний.
        onClick: update ? () => openSettingsSection('updates') : () => openSettings(),
      },
    ],
    provider: [
      {
        id: 'terminal',
        icon: SquareTerminal,
        name: t('terminal.toggle'),
        active: isTerminalOpen,
        onClick: toggleTerminal,
      },
    ],
  }
}
