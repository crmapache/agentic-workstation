import type { LaunchOwner } from '../../connectors/gateway/launches'

/**
 * Конфиг коннекторов IDE для одного процесса разговора (ADR 0029): файл для
 * `--mcp-config` и правила «разрешено всегда» для своих серверов IDE; own - чей это процесс (разговор и его папка), release - процесс кончился
 * (ключ шлюза и процессы команд гаснут, сессия браузера ждёт следующий процесс разговора),
 * idle - работа разговора встала (курсор агента в Chrome и капсула Computer уходят), end -
 * разговор закрыт насовсем (вкладки браузера закрываются сразу).
 */
export type ConnectorsLaunch = {
  path: string
  /** Правила «разрешено всегда» для `--allowedTools`: серверы IDE без вопроса (уведомления). */
  allowed: readonly string[]
  own: (owner: LaunchOwner) => void
  release: () => void
  idle: () => void
  end: () => void
}
