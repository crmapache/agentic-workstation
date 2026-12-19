/**
 * Что пресет сравнивает: модель, усилие, режим и быстрый режим разговора; null - «по умолчанию»
 * самого CLI. fast нет - сторона его не знает (IDE до ADR 0248, провайдер без быстрого режима).
 */
export type PresetSetup = {
  model: string | null
  effort: string | null
  mode: string
  fast?: boolean | undefined
}

/**
 * Какой пресет горит - кнопка под полем окна и плашка телефона (ADR 0096): чьи модель и усилие
 * стоят. Режим в счёт не идёт - его меняют Shift+Tab, принятый план и сам CLI, и кнопка гасла бы
 * на каждом шаге; он только выбирает из равных. Быстрый режим - тоже (ADR 0248), и он весит больше
 * режима: его включают руками и платят за него. Из равных - совпавший и тем, и другим, потом
 * быстрым режимом, потом режимом, иначе первый; -1 - ни один.
 */
export const activePreset = (presets: readonly PresetSetup[], setup: PresetSetup): number => {
  const matching = presets.flatMap((preset, index) =>
    preset.model === setup.model && preset.effort === setup.effort ? [index] : [],
  )
  const sameFast = (index: number) => (presets[index]?.fast ?? false) === (setup.fast ?? false)
  const sameMode = (index: number) => presets[index]?.mode === setup.mode

  return (
    matching.find((index) => sameFast(index) && sameMode(index)) ??
    matching.find(sameFast) ??
    matching.find(sameMode) ??
    matching[0] ??
    -1
  )
}
