import { it, expect, describe } from 'vitest'

import { TranscriptSieve } from './transcript-sieve'

const line = (entry: object) => JSON.stringify(entry)

describe('сито переписки', () => {
  it('выбрасывает чужое об аккаунте и связывает оставшиеся строки', () => {
    const sieve = new TranscriptSieve()
    const passed = [
      { type: 'session-owner', accountUuid: 'host' },
      { type: 'user', uuid: 'a', parentUuid: null },
      { type: 'attachment', uuid: 'b', parentUuid: 'a' },
      { type: 'attachment', uuid: 'c', parentUuid: 'b' },
      { type: 'assistant', uuid: 'd', parentUuid: 'c' },
      { type: 'last-prompt', leafUuid: 'c' },
    ].map((entry) => sieve.pass(line(entry)))

    expect(passed.map((one) => one && (JSON.parse(one) as object))).toEqual([
      null,
      { type: 'user', uuid: 'a', parentUuid: null },
      null,
      null,
      { type: 'assistant', uuid: 'd', parentUuid: 'a' },
      { type: 'last-prompt', leafUuid: 'a' },
    ])
    expect(sieve.kept('c')).toBe('a')
    expect(sieve.kept('d')).toBe('d')
  })

  it('не JSON не проходит', () => {
    expect(new TranscriptSieve().pass('{"type":"user"')).toBeNull()
  })
})
