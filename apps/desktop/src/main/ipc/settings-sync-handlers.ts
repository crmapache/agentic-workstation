import { isRecord } from '@shared/records'
import type { WindowLook } from '@shared/settings-sync'
import { isSyncGroup } from '@shared/settings-sync'
import { ACTIVITY_BAR_IDS } from '@shared/window'
import type { SettingsSyncInvokeContract } from '@shared/ipc/settings-sync.contract'

import type { SettingsRuntime } from '../settings-sync/settings-sync-setup'
import { ProjectSources } from '../settings-sync/sources/projects-source'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'

type SettingsSyncChannels = keyof SettingsSyncInvokeContract

/** Вид окна из окна: число и по раскладке на полосу; негодное - ошибка, а не чужие настройки в облаке. */
const lookOf = (value: unknown): WindowLook => {
  const input = isRecord(value) ? value : {}
  const bars = isRecord(input['bars']) ? input['bars'] : {}
  const { textSize } = input
  if (typeof textSize !== 'number' || !Number.isFinite(textSize)) throw new TypeError('textSize')

  return {
    textSize,
    bars: Object.fromEntries(
      ACTIVITY_BAR_IDS.map((bar) => [bar, isRecord(bars[bar]) ? bars[bar] : null]),
    ) as WindowLook['bars'],
  }
}

/** Каналы настроек между компьютерами (ADR 0280). */
export const createSettingsSyncHandlers = ({
  sync,
  look,
}: SettingsRuntime): Pick<InvokeHandlers, SettingsSyncChannels> => ({
  'settingsSync:state': () => sync.state(),
  'settingsSync:setGroup': ({ group, enabled }) => {
    if (!isSyncGroup(group)) throw new TypeError('group')

    return sync.setGroup(group, enabled === true)
  },
  'settingsSync:restore': () => sync.restore(),
  'settingsSync:keep': () => sync.keep(),
  'settingsSync:forgetProject': ({ key }) => {
    assertString(key, 'key')

    return sync.drop(ProjectSources.nameOf(key))
  },
  'settingsSync:reportLook': (value) => {
    look.report(lookOf(value))
    sync.touch()
  },
})
