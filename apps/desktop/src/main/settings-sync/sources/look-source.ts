import type { IdePrefs } from '@shared/ide-prefs'
import type { WindowLook, WindowLookPatch } from '@shared/settings-sync'
import { ACTIVITY_BAR_IDS } from '@shared/window'

import type { SettingSource, SettingValues } from '../setting-source'
import { patchOf, nameParts, fieldsAsValues } from '../setting-source'

const PREFIX = 'look/window/'

/**
 * Размер текста и кнопки полос: живут в окне, оно говорит, что стоит (report). Окно ещё не сказало -
 * синхронизация о них не знает и ничего не трогает.
 */
export class WindowLookSource implements SettingSource {
  readonly group = 'look'
  readonly prefix = PREFIX
  private look: WindowLook | null = null

  constructor(private readonly send: (patch: WindowLookPatch) => void) {}

  report(look: WindowLook) {
    this.look = look
  }

  knows = () => this.look !== null

  read(): SettingValues {
    if (!this.look) return {}
    const { textSize, bars } = this.look

    return {
      [`${PREFIX}textSize`]: textSize,
      ...Object.fromEntries(ACTIVITY_BAR_IDS.map((bar) => [`${PREFIX}bar/${bar}`, bars[bar]])),
    }
  }

  apply(changes: Parameters<SettingSource['apply']>[0]) {
    const patch: WindowLookPatch = {}

    for (const [name, value] of changes) {
      const [field, id] = nameParts(name, PREFIX)
      const bar = ACTIVITY_BAR_IDS.find((one) => one === id)

      if (field === 'textSize' && typeof value === 'number') patch.textSize = value
      if (field === 'bar' && bar && typeof value === 'object')
        patch.bars = { ...patch.bars, [bar]: value }
    }
    if (!this.look) return

    // Окно ответит тем же через report, а сверка читает итог сразу.
    this.look = {
      textSize: patch.textSize ?? this.look.textSize,
      bars: { ...this.look.bars, ...patch.bars },
    }
    this.send(patch)
  }
}

const LOOK_PREFS = [
  'clockFormat',
  'pasteCollapse',
  'returnAfterComputer',
  'recordWork',
  'authorName',
] as const
const MODEL_PREFS = ['commitAi', 'trackerSortAi'] as const

type Prefs = { value: () => IdePrefs; set: (patch: unknown) => Promise<unknown> }

/** Поля общих настроек IDE: часы и поле чата - вид, цепочки моделей - модели. */
const idePrefsSource = (
  group: 'look' | 'models',
  names: readonly (keyof IdePrefs)[],
  prefs: Prefs,
): SettingSource => {
  const prefix = `${group}/ide/`

  return {
    group,
    prefix,
    read: () => fieldsAsValues(prefix, prefs.value(), names),
    apply: async (changes) => void (await prefs.set(patchOf(changes, prefix, names))),
  }
}

export const idePrefsSources = (prefs: Prefs): SettingSource[] => [
  idePrefsSource('look', LOOK_PREFS, prefs),
  idePrefsSource('models', MODEL_PREFS, prefs),
]
