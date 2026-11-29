/**
 * Разговоры агента ACP, которые сейчас ведёт живой процесс IDE: вкладка панели или прогон
 * сценария. У сессии один писатель: `session/load` другим процессом у Kimi 2.7 пишет в её журнал
 * («Paused after agent resume»), и процесс, который ведёт разговор, на следующем ходе получает
 * «Session was updated by another client» - разговор умирает. Поэтому повтор истории (каталог
 * панели) держимую сессию не трогает: её лента и так идёт вживую, журнал шага прогона читает свой
 * журнал.
 */
const held = new Map<string, number>()

/** Счётом, а не флагом: новый процесс того же разговора поднимается, пока старый гаснет. */
export const holdAcpSession = (sessionId: string): void => {
  held.set(sessionId, (held.get(sessionId) ?? 0) + 1)
}

export const releaseAcpSession = (sessionId: string): void => {
  const left = (held.get(sessionId) ?? 0) - 1

  if (left > 0) held.set(sessionId, left)
  else held.delete(sessionId)
}

export const isAcpSessionHeld = (sessionId: string): boolean => held.has(sessionId)
