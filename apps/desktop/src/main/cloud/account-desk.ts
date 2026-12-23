import type { AccountState, AccountOutcome, AccountErrorCode } from '@shared/account'

import type { CloudErrorCode } from '@agentic-workstation/cloud-protocol/api'

import { CloudFault } from './cloud-client'

const FAULTS: Partial<Record<CloudErrorCode, AccountErrorCode>> = {
  'rate-limited': 'tooOften',
  'signed-out': 'signedOut',
  'email-taken': 'wrongKey',
}

/** Отказ облака - кодом для окна. */
export const errorOf = (error: unknown): AccountErrorCode => {
  if (!(error instanceof CloudFault)) return 'server'

  return (error.code && FAULTS[error.code]) ?? (error.failure === 'offline' ? 'offline' : 'server')
}

/**
 * Состояние аккаунта для окна (ADR 0276): одно на вход и на службу аккаунта. Меняется только здесь,
 * одинаковое второй раз не уходит.
 */
export class AccountDesk {
  constructor(
    public state: AccountState,
    private readonly onState: (state: AccountState) => void,
  ) {}

  set(patch: Partial<AccountState>) {
    const next = { ...this.state, ...patch }

    if (JSON.stringify(next) === JSON.stringify(this.state)) return

    this.state = next
    this.onState(next)
  }

  done(): AccountOutcome {
    return { ok: true, state: this.state }
  }

  fail(code: AccountErrorCode): Extract<AccountOutcome, { ok: false }> {
    return { ok: false, code, state: this.state }
  }
}
