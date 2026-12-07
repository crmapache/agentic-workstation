import { it, expect, describe } from 'vitest'

import { scrubText, SCRUB_MASK, scrubResult, scrubPattern } from './secret-scrub'

const SECRET = 'hunter2-Very$ecret'

describe('scrub', () => {
  const pattern = scrubPattern([SECRET, 'short'])

  it('masks the value as is, in base64, in an address and inside JSON', () => {
    const base64 = Buffer.from(SECRET).toString('base64')
    const text = `a ${SECRET} b ${base64} c ?p=${encodeURIComponent(SECRET)} d ${JSON.stringify({ x: SECRET })}`
    const clean = scrubText(text, pattern)

    expect(clean).not.toContain(SECRET)
    expect(clean).not.toContain(base64.replace(/=+$/, ''))
    expect(clean).not.toContain(encodeURIComponent(SECRET))
    expect(clean.split(SCRUB_MASK).length - 1).toBe(4)
  })

  it('leaves short values alone: they would hit random text', () => {
    expect(scrubText('short answer', pattern)).toBe('short answer')
  })

  it('cleans text parts and structured data, keeps pictures', () => {
    const result = scrubResult(
      {
        content: [
          { type: 'text', text: `value=${SECRET}` },
          { type: 'image', data: 'AAAA', mimeType: 'image/png' },
        ],
        structuredContent: { field: SECRET },
      },
      pattern,
    )

    expect(JSON.stringify(result)).not.toContain(SECRET)
    expect(result.content[1]).toEqual({ type: 'image', data: 'AAAA', mimeType: 'image/png' })
  })

  it('returns the same answer when there is nothing to hide', () => {
    const answer = { content: [{ type: 'text' as const, text: 'nothing here' }] }

    expect(scrubResult(answer, pattern)).toBe(answer)
    expect(scrubResult(answer, null)).toBe(answer)
  })
})
