import type { PairRequest } from '@agentic-workstation/cloud-protocol/account-api'
import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import type { PairSecret, PairTranscript } from '@agentic-workstation/cloud-protocol/node-pairing'
import {
  pairNumber,
  sealForPair,
  newPairSecret,
  pairCommitment,
} from '@agentic-workstation/cloud-protocol/node-pairing'

import type { MemberClient } from './account-client'

export type PairingHostOptions = {
  account: CloudAccount
  /** Открытый ключ этого компьютера: по нему видно, что на просьбу ответили мы. */
  device: string
  client: Pick<MemberClient, 'offerPair' | 'answerPair'>
  /**
   * Спросить человека системным окном: впустить ли компьютер, на экране которого это же число.
   * signal - просьба кончилась (человек ушёл с того компьютера, вышел срок): окно закрывается.
   */
  confirm: (computer: string, number: string, signal: AbortSignal) => Promise<boolean>
}

const halfOf = ({ key, nonce }: PairSecret) => ({ key, nonce })

/**
 * Компьютер аккаунта отвечает новому (ADR 0276). Просьба приезжает с забором записей: сначала IDE
 * сама показывает свою половину, а когда новый компьютер открыл обязательство - сверяет его,
 * считает число и спрашивает человека. Ключ аккаунта уходит только после «да» и только шифром под
 * обе половины: сервер его не прочтёт.
 */
export class PairingHost {
  private current: {
    id: string
    secret: PairSecret
    asked: boolean
    gone: AbortController
  } | null = null

  constructor(private readonly options: PairingHostOptions) {}

  /** Просьба из забора; null - просьб нет. */
  async handle(request: PairRequest | null): Promise<void> {
    if (this.current && this.current.id !== request?.id) this.stop()
    if (!request) return

    const { client, device } = this.options

    if (request.offeredBy === null) {
      this.current ??= {
        id: request.id,
        secret: newPairSecret(),
        asked: false,
        gone: new AbortController(),
      }
      // Другой компьютер мог ответить раньше - тогда сервер откажет, и ведёт передачу он.
      await client.offerPair(request.id, halfOf(this.current.secret)).catch(() => this.stop())

      return
    }

    const { current } = this

    if (!current || request.offeredBy !== device || !request.revealed || current.asked) return

    current.asked = true

    // Открыто не то, что обещано: кто-то подменил ключ нового компьютера по дороге.
    if (pairCommitment(request.revealed) !== request.commitment) {
      console.warn('[cloud] новый компьютер открыл не своё обязательство')
      await client.answerPair(request.id, null)

      return
    }

    const transcript: PairTranscript = {
      joining: request.revealed,
      trusted: halfOf(current.secret),
      account: this.options.account.publicKey,
    }
    const isAllowed = await this.options.confirm(
      request.device.name,
      pairNumber(transcript),
      current.gone.signal,
    )

    if (current.gone.signal.aborted) return

    await client.answerPair(
      request.id,
      isAllowed ? sealForPair(this.options.account.secret, current.secret, transcript) : null,
    )
  }

  /** Просьба кончилась или облако гаснет: окно вопроса закрывается. */
  stop() {
    this.current?.gone.abort()
    this.current = null
  }
}
