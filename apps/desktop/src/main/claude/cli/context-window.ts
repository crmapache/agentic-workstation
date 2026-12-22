import type { Environment } from '../../process/shell-env'
import type { CliFeatures } from './cli-features'

/** Переменная CLI с тем же смыслом: единственное, что сильнее флага. */
const WINDOW_VARIABLE = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'

/** Что из выбранного окна дойдёт до этого CLI: старый флага не знает и с ним не поднялся бы. */
export const windowFor = (tokens: number | null, features: CliFeatures): number | null =>
  features.autoCompactWindow ? tokens : null

/**
 * Окно контекста процессу CLI (ADR 0267). Флагом, а не настройкой: он сильнее любого слоя
 * настроек, включая запись модели и управляемые, доходит и туда, куда настройки человека не
 * доходят (задания project и taskOnly, `--safe-mode`), и сохранённое не меняет.
 */
export const contextWindowArgs = (tokens: number | null, features: CliFeatures): string[] => {
  const window = windowFor(tokens, features)

  return window === null ? [] : ['--autocompact', String(window)]
}

/**
 * Окружение процесса с выбранным окном: переменная из оболочки человека перебила бы флаг, а выбор
 * живёт в IDE. Не выбрано - окружение как было.
 */
export const contextWindowEnv = (
  env: Environment,
  tokens: number | null,
  features: CliFeatures,
): Environment =>
  windowFor(tokens, features) === null
    ? env
    : Object.fromEntries(Object.entries(env).filter(([name]) => name !== WINDOW_VARIABLE))
