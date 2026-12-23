import type { HubPort } from './browser-hub'
import type { HeldTab } from './browser-sessions'

/**
 * Разбудить вкладку перед работой в ней (ADR 0273). Chrome замораживает фоновые вкладки: в свёрнутой
 * группе - через пять минут, а ещё на батарее и когда их открыто много. Подключённый отладчик этому не
 * мешает. Замороженная отвечает на простое выражение, но сеть и таймеры в ней стоят: чтение, которое
 * ждёт ответа сайта, не кончается никогда. Будит её сам Chrome, поэтому команда проходит и тогда, когда
 * страница молчит; видимой или активной вкладка от этого не становится.
 */
export const thaw = async (hub: HubPort, tab: HeldTab): Promise<void> => {
  await hub
    .request(tab.profileKey, 'cdp', {
      tabId: tab.tabId,
      method: 'Page.setWebLifecycleState',
      params: { state: 'active' },
    })
    .catch(() => undefined)
}
