import type { ClaudeService } from '../../claude/claude-service'
import type { Environment } from '../../process/shell-env'
import { environmentFor } from '../../claude/accounts/account-env'
import type { EngineAccounts } from '../../scenarios/engine/engine-core'

/**
 * Аккаунты для прогонов - из аккаунтов панели (main/claude/accounts): свой аккаунт в работе и его
 * смена (прогон идёт за ней, как вкладки, ADR 0174), имена для заметок и общая с вкладками
 * память отказов лимита. Двойники одного входа панель склеивает сама (account-upkeep), поэтому
 * «тот же» - это тот же id.
 */
export const scenarioAccounts = (claude: ClaudeService): EngineAccounts => ({
  current: () => claude.accounts.own,
  label: (id) => {
    const row = claude.accounts.view.accounts.find((one) => one.id === id)

    return row?.alias || row?.email || ''
  },
  refusedUntil: (id, now) => {
    const until = claude.panel.accountFacts().refusedUntil?.[id] ?? null

    return until !== null && until > now ? until : null
  },
  same: (left, right) => left === right,
  noteRefused: (id, until) => claude.panel.noteRefusal(id, until),
  noteLimitEvent: (id, message) => claude.usage.noteLimitEvent(id, message),
  watch: (listener) => claude.panel.followAccount(listener),
})

/** Окружение CLI аккаунта прогона; null - такого аккаунта больше нет. */
export const scenarioEnv = (
  claude: ClaudeService,
  accountId: string,
  base: Environment,
): Environment | null => {
  const drawer = claude.accounts.drawerFor(accountId)

  return drawer === undefined ? null : environmentFor(base, drawer)
}
