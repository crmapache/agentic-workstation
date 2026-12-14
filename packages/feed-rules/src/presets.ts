/** Что пресет сравнивает: модель, усилие и режим разговора; null - «по умолчанию» самого CLI. */
export type PresetSetup = { model: string | null; effort: string | null; mode: string }

/**
 * Какой пресет горит - кнопка под полем окна и плашка телефона (ADR 0096): чьи модель и усилие
 * стоят. Режим в счёт не идёт - его меняют Shift+Tab, принятый план и сам CLI, и кнопка гасла бы
 * на каждом шаге; он только выбирает из двух равных: совпал и он - тот, иначе первый; -1 - ни один.
 */
export const activePreset = (presets: readonly PresetSetup[], setup: PresetSetup): number => {
  const matching = presets.flatMap((preset, index) =>
    preset.model === setup.model && preset.effort === setup.effort ? [index] : [],
  )

  return matching.find((index) => presets[index]?.mode === setup.mode) ?? matching[0] ?? -1
}
