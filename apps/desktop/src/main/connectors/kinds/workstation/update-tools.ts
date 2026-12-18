import type { NativeTool } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'

/**
 * Обновление самой IDE (ADR 0182). /build зовёт проверку сразу после выпуска: таймер увидел бы
 * его только через 10 минут. Ступень `read`: проверка не делает ничего сверх того, что сделал бы
 * таймер, - уведомление в окне, а ставит новую версию только кнопка человека.
 */
export const UPDATE_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'check_updates',
    description:
      "Check right now whether a newer Agentic Workstation release is out, without waiting for the periodic check. A newer one shows the update notice in the IDE window; installing it is the person's click. kind: offered - the notice is shown; current - no newer release; dismissed - the person closed the notice, the version waits in Settings > Updates and as a dot on the settings gear; busy - it is already downloading or installing; unreachable - the release feed did not answer.",
    access: 'read',
    inputSchema: { type: 'object', properties: {} },
    run: async (_args, ports) => ({
      installed: ports.updates.currentVersion,
      ...(await ports.updates.check()),
    }),
  },
]
