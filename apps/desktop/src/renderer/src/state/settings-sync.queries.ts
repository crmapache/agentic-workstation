import { useEffect } from 'react'

import type { SyncGroup, WindowLook, SettingsSyncState } from '@shared/settings-sync'
import { OFF_SETTINGS_SYNC } from '@shared/settings-sync'
import { ACTIVITY_BAR_IDS } from '@shared/window'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { useBarButtonsStore } from './bar-buttons.store'
import { restoreArrangements } from './bar-buttons.utils'
import { QUERY_KEYS } from './query-keys'
import { useTextSizeStore } from './text-size.store'

/** Настройки между компьютерами аккаунта (ADR 0280): что ездит и что при входе заменилось. */
export const useSettingsSync = (): SettingsSyncState =>
  useQuery({
    queryKey: QUERY_KEYS.settingsSync,
    queryFn: () => invoke('settingsSync:state'),
    staleTime: Infinity,
  }).data ?? OFF_SETTINGS_SYNC

/** Действия: новое состояние приходит событием. */
export const settingsSyncActions = {
  setGroup: (group: SyncGroup, enabled: boolean) =>
    invoke('settingsSync:setGroup', { group, enabled }),
  restore: () => invoke('settingsSync:restore'),
  keep: () => invoke('settingsSync:keep'),
  forgetProject: (key: string) => invoke('settingsSync:forgetProject', { key }),
}

const lookNow = (): WindowLook => {
  const { bars } = useBarButtonsStore.getState()

  return {
    textSize: useTextSizeStore.getState().textSize,
    bars: Object.fromEntries(
      ACTIVITY_BAR_IDS.map((bar) => [bar, bars[bar] ?? null]),
    ) as WindowLook['bars'],
  }
}

/**
 * Подписка, одна на окно. Размер текста и кнопки полос живут в самом окне: о каждой правке оно
 * говорит главному процессу и ставит то, что пришло с другого компьютера.
 */
export const useSettingsSyncEvents = () => {
  const queryClient = useQueryClient()

  useIpcEvent('settingsSync:changed', (state) => {
    queryClient.setQueryData(QUERY_KEYS.settingsSync, state)
  })
  useIpcEvent('settingsSync:look', ({ textSize, bars }) => {
    if (textSize !== undefined) useTextSizeStore.getState().setTextSize(textSize)
    if (bars) {
      const next = Object.fromEntries(
        Object.entries({ ...useBarButtonsStore.getState().bars, ...bars }).filter(
          ([, bar]) => bar !== null,
        ),
      )

      useBarButtonsStore.setState({ bars: restoreArrangements({ bars: next }) })
    }
  })

  useEffect(() => {
    const report = () => void invoke('settingsSync:reportLook', lookNow())
    const stops = [useTextSizeStore.subscribe(report), useBarButtonsStore.subscribe(report)]

    report()

    return () => stops.forEach((stop) => stop())
  }, [])
}
