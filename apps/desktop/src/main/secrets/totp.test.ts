import { it, expect, describe } from 'vitest'

import { totpCode, parseTotp } from './totp'

// Эталон RFC 6238, приложение B: ключ «12345678901234567890» в ASCII, 8 знаков.
const RFC_SHA1 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('totp', () => {
  it('matches the RFC 6238 test vectors', () => {
    const key = parseTotp(`otpauth://totp/Test?secret=${RFC_SHA1}&digits=8`)

    expect(key).not.toBeNull()
    expect(totpCode(key!, 59_000).code).toBe('94287082')
    expect(totpCode(key!, 1_111_111_109_000).code).toBe('07081804')
    expect(totpCode(key!, 2_000_000_000_000).code).toBe('69279037')
  })

  it('reads a bare base32 key with spaces and lower case as six digits every 30 seconds', () => {
    const key = parseTotp('gezd gnbv gy3t qojq gezd gnbv gy3t qojq')

    expect(key?.digits).toBe(6)
    expect(key?.period).toBe(30)
    expect(totpCode(key!, 59_000)).toEqual({ code: '287082', validUntil: 60_000 })
  })

  it('refuses what is not a key', () => {
    expect(parseTotp('')).toBeNull()
    expect(parseTotp('not base32!')).toBeNull()
    expect(parseTotp('otpauth://hotp/x?secret=GEZDGNBV')).toBeNull()
    expect(parseTotp('otpauth://totp/x?secret=GEZDGNBV&digits=4')).toBeNull()
  })
})
