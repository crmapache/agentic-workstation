import type { ClaudeService } from '../claude-service'
import { environmentFor } from '../accounts/account-env'
import type { Environment } from '../cli/shell-env'
import type { EngineAccounts } from './engine/engine-core'

/** Самое полное окно всего тарифа (пять часов, неделя), проценты; null - не измерен. */
const fullestOf = (claude: ClaudeService, id: string): number | null => {
  const windows = claude.usage.view[id]?.windows.filter((window) => !window.model) ?? []

  return windows.length > 0 ? Math.max(...windows.map((window) => window.percent)) : null
}

/**
 * Аккаунты для прогонов - из аккаунтов панели (main/claude/accounts, usage): выбор человека,
 * имена для заметок, запас каждого и общая память отказов, которую пишут и вкладки.
 */
export const scenarioAccounts = (claude: ClaudeService): EngineAccounts => {
  const rows = () => claude.accounts.view.accounts
  // Одна подписка - один аккаунт (почта и организация), а не одна почта: два места одного
  // человека в двух организациях - два счёта. Обычный вход - по свежему ответу его хранилища.
  const keyOf = (id: string) => claude.accounts.keyOf(id)
  const same = (left: string, right: string) =>
    left === right || (keyOf(left) !== null && keyOf(left) === keyOf(right))

  return {
    current: () => claude.accounts.current,
    label: (id) => {
      const row = rows().find((one) => one.id === id)

      return row?.alias || row?.email || ''
    },
    candidates: (here) => {
      const refused = claude.getState().accounts.refusedUntil ?? {}

      // Вышедшие из входа не кандидаты: процесс на них не поднимется.
      return rows()
        .filter((row) => row.signedIn !== false)
        .map((row) => ({
          id: row.id,
          refusedUntil: refused[row.id] ?? null,
          fullest: fullestOf(claude, row.id),
          twinOfHere: row.id !== here && same(row.id, here),
          runs: null,
        }))
    },
    same,
    noteRefused: (id, until) => claude.panel.noteRefusal(id, until),
  }
}

/** Окружение CLI аккаунта прогона; null - такого аккаунта больше нет. */
export const scenarioEnv = (
  claude: ClaudeService,
  accountId: string,
  base: Environment,
): Environment | null => {
  const drawer = claude.accounts.drawerFor(accountId)

  return drawer === undefined ? null : environmentFor(base, drawer)
}
