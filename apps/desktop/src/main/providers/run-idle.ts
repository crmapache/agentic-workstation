import type { CliMessage } from '../claude/cli/cli-messages'
import { BackgroundWork } from '../scenarios/engine/stream-reading'

/**
 * Когда у прогона без вкладки (сценарий, задание) встала работа - по его потоку: конец хода без
 * фоновых помощников. Тогда коннекторы закрывают вкладки агента в Chrome, снимают курсор и капсулу
 * Computer, не дожидаясь конца сессии. Помощники ещё идут - работа не встала: их отчёт поднимет
 * новый ход, а вкладка нужна им сейчас (ADR 0273). У разговора панели то же решает isWorking.
 */
export const idleAfterTurn = (idle: () => void): ((message: CliMessage) => void) => {
  const background = new BackgroundWork()

  return (message) => {
    background.read(message)

    if (message.type === 'result' && !background.busy()) idle()
  }
}
