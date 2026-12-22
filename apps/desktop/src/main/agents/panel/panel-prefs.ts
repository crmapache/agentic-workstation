import { isAbsolute } from 'node:path'

import { contextWindowProblem } from '@shared/context-window'
import type { EffortLevel, PermissionMode } from '@shared/conversation'
import type { PanelPrefs, SetupPreset, PanelPrefsPatch } from '@shared/panel-prefs'
import {
  PRESET_NAME_MAX,
  GAUGE_VIVID_CALM,
  GAUGE_VIVID_FULL,
  MAX_SETUP_PRESETS,
  MODEL_NAME_PATTERN,
  DEFAULT_PANEL_PREFS,
} from '@shared/panel-prefs'

/** Своих моделей не больше тридцати: это список для меню, а не каталог. */
const MAX_CUSTOM_MODELS = 30

/** Спрятанных показаний не больше полусотни: их под полем - единицы. */
const MAX_HIDDEN_METERS = 50

/** Ключ показания - группа окна и имя модели от сервера: строка без переводов строк. */
const METER_KEY_PATTERN = /^[^\n\r\0]{1,120}$/

/** Имя пресета - подпись кнопки: одна строка без управляющих знаков. */
const CONTROL_CHARS = /\p{Cc}/u

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const oneOf = <T extends string>(value: unknown, options: readonly T[]): T | undefined =>
  options.find((option) => option === value)

const clamp = (value: unknown, min: number, max: number): number | undefined =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : undefined

/**
 * Имя модели, пригодное для аргумента запуска, или undefined. С дефиса - нет: CLI
 * прочёл бы его флагом, а не значением `--model`.
 */
export const usableModel = (value: unknown): string | undefined => {
  const name = typeof value === 'string' ? value.trim() : ''

  return MODEL_NAME_PATTERN.test(name) && !name.startsWith('-') ? name : undefined
}

/**
 * Путь к CLI провайдера, заданный руками: пусто или абсолютный путь без переводов строк (на
 * Windows - с диском, `C:\…`). Что по пути правда нужный CLI, проверяет поиск CLI провайдера на
 * каждом запуске (у Claude - claude/cli/cli-path.ts), а не разбор настроек.
 */
const cliPath = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined

  const path = value.trim()

  return path === '' || (isAbsolute(path) && !/[\n\r\0]/.test(path) && path.length < 1024)
    ? path
    : undefined
}

/** Ключи спрятанных показаний: строки узнаваемого вида, без повторов. */
const meterKeys = (value: unknown): string[] | undefined =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (key): key is string => typeof key === 'string' && METER_KEY_PATTERN.test(key),
          ),
        ),
      ].slice(0, MAX_HIDDEN_METERS)
    : undefined

/** Поле «как в последней вкладке» (null) или значение из списка. */
const pinned = <T extends string>(value: unknown, options: readonly T[]): T | null | undefined =>
  value === null ? null : oneOf(value, options)

/**
 * Что провайдер панели принимает в настройках: его уровни усилия и режимы (ADR 0083), задаёт ли
 * IDE его окно контекста (ADR 0267). Умолчания нет: правила называет код провайдера, общий разбор
 * ни за кого не подставляет правила Claude.
 */
export type PrefsRules = {
  efforts: readonly EffortLevel[]
  modes: readonly PermissionMode[]
  contextWindow: boolean
}

/**
 * Окно контекста: число, которое примет CLI, или null - «как решит CLI». Негодное не прижимается к
 * пределу, как ползунок: человек увидел бы не то, что набрал. Провайдеру без своего окна поле чужое.
 */
const contextWindow = (value: unknown, rules: PrefsRules): number | null | undefined => {
  if (!rules.contextWindow) return undefined
  if (value === null) return null

  return typeof value === 'number' && contextWindowProblem(value) === null ? value : undefined
}

/**
 * Один пресет или null, если он негоден: имя - короткая строка, модель - пусто или имя для
 * аргумента запуска, усилие и режим - из списков провайдера панели (ADR 0096).
 */
const parsePreset = (value: unknown, rules: PrefsRules): SetupPreset | null => {
  const input = record(value)
  const name = typeof input['name'] === 'string' ? input['name'].trim() : ''

  if (!name || name.length > PRESET_NAME_MAX || CONTROL_CHARS.test(name)) return null

  const model = input['model'] === null ? null : usableModel(input['model'])
  const effort = pinned(input['effort'], rules.efforts)
  const mode = oneOf(input['mode'], rules.modes)

  if (model === undefined || effort === undefined || mode === undefined) return null

  // Пресет до быстрого режима (ADR 0248) его не трогал: читается выключенным.
  return { name, model, effort, mode, fast: input['fast'] === true }
}

/**
 * Пресеты из записи: негодный пропускается, остальные - по порядку, не больше трёх. Уровень
 * или режим, которого провайдер больше не знает, снимает только свой пресет, а не все.
 */
const parsePresets = (value: unknown, rules: PrefsRules): SetupPreset[] | undefined =>
  Array.isArray(value)
    ? value
        .map((item) => parsePreset(item, rules))
        .filter((preset) => preset !== null)
        .slice(0, MAX_SETUP_PRESETS)
    : undefined

/**
 * Годен ли каждый пресет патча из окна: негодный - отказ всего поля, а не тихая потеря кнопки,
 * которую человек только что настроил.
 */
const presetsIntact = (value: unknown, rules: PrefsRules): boolean =>
  Array.isArray(value) &&
  value.length <= MAX_SETUP_PRESETS &&
  value.every((item) => parsePreset(item, rules) !== null)

/**
 * Кнопок не больше, чем пресетов: кнопка без пресета ничего бы не ставила. Удалённая своя
 * модель снимается с пресетов, как с новых вкладок: иначе кнопка ставила бы имя, которого в
 * меню больше нет.
 */
const settlePresets = (prefs: PanelPrefs, removedModels: readonly string[]): PanelPrefs => {
  const presets = prefs.presets.map((preset) =>
    preset.model !== null && removedModels.includes(preset.model)
      ? { ...preset, model: null }
      : preset,
  )

  return { ...prefs, presets, presetCount: Math.min(prefs.presetCount, presets.length) }
}

/**
 * Только то, что в записи узнаваемо: чужое и битое отбрасывается поле за полем, а не
 * роняет все настройки разом. Уровни и режимы - провайдера панели (у Codex свои).
 */
const parseFields = (value: unknown, rules: PrefsRules): PanelPrefsPatch => {
  const input = record(value)
  const fields: { [Key in keyof PanelPrefs]: PanelPrefs[Key] | undefined } = {
    newTabModel: input['newTabModel'] === null ? null : usableModel(input['newTabModel']),
    newTabEffort: pinned(input['newTabEffort'], rules.efforts),
    newTabMode: pinned(input['newTabMode'], rules.modes),
    newTabFast:
      input['newTabFast'] === null || typeof input['newTabFast'] === 'boolean'
        ? input['newTabFast']
        : undefined,
    gaugeVivid: clamp(input['gaugeVivid'], GAUGE_VIVID_CALM, GAUGE_VIVID_FULL),
    shareEditor: typeof input['shareEditor'] === 'boolean' ? input['shareEditor'] : undefined,
    hiddenMeters: meterKeys(input['hiddenMeters']),
    modelLimits: typeof input['modelLimits'] === 'boolean' ? input['modelLimits'] : undefined,
    customModels: Array.isArray(input['customModels'])
      ? [
          ...new Set(input['customModels'].map(usableModel).filter((name) => name !== undefined)),
        ].slice(0, MAX_CUSTOM_MODELS)
      : undefined,
    cliPath: cliPath(input['cliPath']),
    contextWindow: contextWindow(input['contextWindow'], rules),
    presetCount: clamp(input['presetCount'], 0, MAX_SETUP_PRESETS),
    presets: parsePresets(input['presets'], rules),
  }

  return Object.fromEntries(Object.entries(fields).filter(([, field]) => field !== undefined))
}

/** Настройки с диска: чего нет или что не разобралось - по умолчанию. */
export const parsePanelPrefs = (value: unknown, rules: PrefsRules): PanelPrefs =>
  settlePresets({ ...DEFAULT_PANEL_PREFS, ...parseFields(value, rules) }, [])

/**
 * Изменение из окна поверх текущих. Названное, но негодное поле - ошибка, а не тихий
 * пропуск: окно не должно думать, что настройка встала.
 */
export const applyPrefsPatch = (
  prefs: PanelPrefs,
  patch: unknown,
  rules: PrefsRules,
): PanelPrefs => {
  const input = record(patch)
  const parsed = parseFields(patch, rules)
  const rejected = Object.keys(input).filter(
    (key) => !(key in parsed) || (key === 'presets' && !presetsIntact(input[key], rules)),
  )

  if (rejected.length > 0) throw new Error(`Недопустимые настройки: ${rejected.join(', ')}`)

  const next = { ...prefs, ...parsed }
  const removed = prefs.customModels.filter((model) => !next.customModels.includes(model))

  // Удалённая своя модель снимается и с новых вкладок: иначе каждая новая вкладка
  // стартовала бы на имени, которого в меню больше нет.
  return settlePresets(
    next.newTabModel !== null && removed.includes(next.newTabModel)
      ? { ...next, newTabModel: null }
      : next,
    removed,
  )
}
