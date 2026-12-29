import type { ClaudeAccount } from '@shared/accounts'
import type { ProviderId } from '@shared/providers'
import { sharedKeyIdOf, sharedAccountId } from '@shared/shared-account'
import type { JoinedKey, JoinedState } from '@shared/sharing'

import type { GuestPorts } from '../sharing-service'
import type { Channel } from '../wire/channels'

/** Что панелям провайдеров нужно от общих аккаунтов: список и агент у хозяина. */
export type SharedAccountsSource = {
  joined: () => readonly JoinedKey[]
  openAgent: (keyId: string, request: Record<string, unknown>, ports: GuestPorts) => Channel | null
}

/** Хозяин может вернуться сам: доступ не закрыт. */
const WAITING: readonly JoinedState[] = ['calling', 'away', 'paused', 'spent']

/**
 * Чужие аккаунты одного провайдера. Служба общих аккаунтов поднимается позже панелей, поэтому
 * источник ставится потом; до него чужих аккаунтов просто нет.
 */
export class SharedAccounts {
  private source: SharedAccountsSource | null = null

  constructor(private readonly provider: ProviderId) {}

  attach(source: SharedAccountsSource): void {
    this.source = source
  }

  /**
   * Аккаунты строками списка панели. Не вошёл - только когда хозяин не пускает: просто спит - чат
   * остаётся на виду, а не за экраном входа.
   */
  get rows(): ClaudeAccount[] {
    return this.keys.map(({ id, state, hostLabel }) => ({
      id: sharedAccountId(id),
      alias: '',
      email: '',
      plan: '',
      signedIn: state === 'online' ? true : WAITING.includes(state) ? null : false,
      external: false,
      shared: { state, hostLabel },
    }))
  }

  has(accountId: string): boolean {
    return this.keys.some((key) => sharedAccountId(key.id) === accountId)
  }

  open(accountId: string, request: Record<string, unknown>, ports: GuestPorts): Channel | null {
    const keyId = sharedKeyIdOf(accountId)

    return keyId === null ? null : (this.source?.openAgent(keyId, request, ports) ?? null)
  }

  private get keys(): JoinedKey[] {
    return (this.source?.joined() ?? []).filter((key) => key.provider === this.provider)
  }
}
