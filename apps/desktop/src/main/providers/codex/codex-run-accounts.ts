import type { EngineAccounts } from '../../scenarios/engine/engine-core'
import type { CodexRunFacts } from './codex-run-process'

/**
 * Аккаунты Codex для прогонов: аккаунт в работе у панели Codex и его смена (прогон идёт за ней,
 * ADR 0174), имена для заметок. Память отказов лимита - здесь: у панели Codex своей нет, а
 * прогоны одного сеанса IDE должны знать отказы друг друга, чтобы не стучаться в аккаунт до
 * сброса. Двойников Codex не склеивает - «тот же» - это тот же id.
 */
export const codexRunAccounts = (
  facts: Pick<CodexRunFacts, 'desk' | 'followAccount'>,
): EngineAccounts => {
  const refused = new Map<string, number>()
  const { accounts } = facts.desk

  return {
    current: () => accounts.current,
    label: (id) => {
      const row = accounts.list.find((one) => one.id === id)

      return row ? row.alias || row.email : ''
    },
    refusedUntil: (id, now) => {
      const until = refused.get(id) ?? null

      return until !== null && until > now ? until : null
    },
    same: (left, right) => left === right,
    noteRefused: (id, until) => refused.set(id, until),
    watch: (listener) => facts.followAccount(listener),
  }
}
