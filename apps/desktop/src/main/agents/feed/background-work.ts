import type { ConversationRuntime } from '../conversation/conversation-runtime'

/** Фон процесса CLI, который переживает ход: что о нём знает сборщик ленты провайдера. */
export type BackgroundSource = {
  readonly hasBackgroundWork: boolean
  readonly hasBackgroundCommands: boolean
  readonly hasWakeup: boolean
}

/**
 * Ход кончился, а работа запроса - нет: идут фоновые агенты или флот, фоновая команда,
 * наблюдатель Monitor, или агент поставил себе будильник. Всё это CLI держит в своём процессе
 * и сам будит агента новым ходом: отчётом агента, концом команды, событием наблюдателя, сроком
 * будильника. У команды и наблюдателя на CLI 2.1.293 всегда есть срок (команда - до 2 ч,
 * наблюдатель - до 30 мин), и по нему они тоже будят агента, так что dev-сервер в фоне держит
 * работу не вечно. Пока так - «готово» не звучит, вкладка горит «работает», часы «Worked» идут,
 * а процесс не спит и не перезапускается: сон убил бы фон молча.
 */
export const awaitsBackground = (source: BackgroundSource): boolean =>
  source.hasBackgroundWork || source.hasBackgroundCommands || source.hasWakeup

/**
 * Фон начал или кончил работу - точка вкладки говорит «работает» и после хода. Кончился между
 * ходами - агент тут же будит себя ходом с отчётом (CLI Claude, Kimi), и вкладка ждёт этого хода
 * graceMs, а не мигает «готово» на миг между ними (и коннекторы не убирают курсор агента, который
 * сейчас вернётся). Хода нет и через паузу - фон остановил человек: работа встала, часы «Worked»
 * закрыты.
 */
export const noteBackground = (
  runtime: ConversationRuntime,
  source: BackgroundSource,
  graceMs: number,
): void => {
  const awaits = awaitsBackground(source)

  if (runtime.meta.backgroundWork === awaits) return
  if (awaits || runtime.turnActive) return runtime.update({ backgroundWork: awaits })

  setTimeout(() => {
    const settled = runtime.meta.backgroundWork && !awaitsBackground(source)

    if (!runtime.isDisposed && !runtime.turnActive && settled) runtime.syncStatus()
  }, graceMs).unref()
}
