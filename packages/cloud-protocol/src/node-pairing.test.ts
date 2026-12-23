import { it, expect, describe } from 'vitest'

import { accountOf, newAccountSecret } from './node-account.ts'
import {
  pairNumber,
  sealForPair,
  openFromPair,
  newPairSecret,
  pairCommitment,
  type PairSecret,
  type PairTranscript,
} from './node-pairing.ts'

const half = ({ key, nonce }: PairSecret) => ({ key, nonce })

const pair = () => {
  const secret = newAccountSecret()
  const joining = newPairSecret()
  const trusted = newPairSecret()
  const transcript: PairTranscript = {
    joining: half(joining),
    trusted: half(trusted),
    account: accountOf(secret).publicKey,
  }

  return { secret, joining, trusted, transcript }
}

describe('передача ключа новому компьютеру', () => {
  it('ключ доходит, а число на двух экранах одно', () => {
    const { secret, joining, trusted, transcript } = pair()
    const sealed = sealForPair(secret, trusted, transcript)

    expect(openFromPair(sealed, joining, transcript)?.equals(secret)).toBe(true)
    expect(pairNumber(transcript)).toMatch(/^\d{6}$/)
    expect(pairNumber({ ...transcript })).toBe(pairNumber(transcript))
  })

  it('подменённая половина меняет и число, и ключ шифра', () => {
    const { secret, joining, trusted, transcript } = pair()
    const middle = newPairSecret()
    const seenByTrusted = { ...transcript, joining: half(middle) }

    expect(pairNumber(seenByTrusted)).not.toBe(pairNumber(transcript))
    expect(
      openFromPair(sealForPair(secret, trusted, seenByTrusted), joining, transcript),
    ).toBeNull()
  })

  it('обязательство держит и ключ, и число', () => {
    const one = newPairSecret()

    expect(pairCommitment(half(one))).toBe(pairCommitment(half(one)))
    expect(pairCommitment({ ...half(one), nonce: newPairSecret().nonce })).not.toBe(
      pairCommitment(half(one)),
    )
  })

  it('испорченный шифр и мусор не открываются', () => {
    const { secret, joining, trusted, transcript } = pair()
    const sealed = Buffer.from(sealForPair(secret, trusted, transcript), 'base64url')

    sealed[20] = (sealed[20] ?? 0) ^ 1

    expect(openFromPair(sealed.toString('base64url'), joining, transcript)).toBeNull()
    expect(openFromPair('мусор', joining, transcript)).toBeNull()
  })
})
