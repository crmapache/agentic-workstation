import type { DeviceInfo, PairStatus } from '@agentic-workstation/cloud-protocol/account-api'
import { MAX_WAIT_SECONDS } from '@agentic-workstation/cloud-protocol/api'
import type { PairTranscript } from '@agentic-workstation/cloud-protocol/node-pairing'
import {
  pairNumber,
  openFromPair,
  newPairSecret,
  pairCommitment,
} from '@agentic-workstation/cloud-protocol/node-pairing'

import type { GuestClient } from './account-client'
import { CloudFault } from './cloud-client'

export type PairingGuestOptions = {
  client: Pick<GuestClient, 'startPair' | 'revealPair' | 'pairStatus'>
  session: string
  /** Открытый ключ аккаунта, чей ключ просим. */
  account: string
  info: DeviceInfo
  /** Другой компьютер ответил: его имя и число, которое должно стоять на обоих экранах. */
  onNumber: (number: string, from: string) => void
  /** Человек ушёл с этого шага. */
  signal: AbortSignal
  /** Сколько сервер держит ответ без новостей; в тестах - меньше. */
  waitSeconds?: number
  /** Пауза после обрыва связи. */
  retryMs?: number
}

const RETRY_MS = 3_000

/** Чем кончилась просьба: ключ, «нет» человека или вышел срок (или с шага ушли). */
export type PairingResult = Buffer | 'denied' | 'expired'

/**
 * Новый компьютер просит ключ аккаунта у другого (ADR 0276): обещает свою половину отпечатком, ждёт
 * половину другого, открывает свою, показывает число и ждёт «да» человека на том компьютере.
 */
export const askForAccountKey = async (options: PairingGuestOptions): Promise<PairingResult> => {
  const { client, signal } = options
  const wait = options.waitSeconds ?? MAX_WAIT_SECONDS
  const secret = newPairSecret()
  const own = { key: secret.key, nonce: secret.nonce }
  const { id } = await client.startPair(options.session, pairCommitment(own), options.info)
  let transcript: PairTranscript | null = null

  while (!signal.aborted) {
    const status: PairStatus | null = await client
      .pairStatus(id, transcript ? 'offered' : 'waiting', wait)
      .catch(async (error: unknown) => {
        // Обрыв связи просьбу не снимает: она живёт на сервере, спросим снова.
        if (!(error instanceof CloudFault) || error.failure !== 'offline') throw error

        await new Promise((resolve) => setTimeout(resolve, options.retryMs ?? RETRY_MS))

        return null
      })

    if (status === null || status.state === 'waiting') continue
    if (status.state === 'denied') return 'denied'
    if (status.state === 'expired') return 'expired'

    if (status.state === 'offered') {
      if (transcript) continue

      transcript = {
        joining: own,
        trusted: { key: status.offer.key, nonce: status.offer.nonce },
        account: options.account,
      }
      await client.revealPair(id, own)
      options.onNumber(pairNumber(transcript), status.offer.from)
      continue
    }

    const opened = transcript ? openFromPair(status.sealed, secret, transcript) : null

    // Шифр не открылся нашей половиной: ключ отдавали не нам.
    return opened ?? 'denied'
  }

  return 'expired'
}
