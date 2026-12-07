import { it, expect, describe } from 'vitest'

import { generatePassword } from './secret-password'
import { hostOfUrl, siteMatches } from './secret-sites'

describe('hostOfUrl', () => {
  it('reads a bare host and a full address the same', () => {
    expect(hostOfUrl('github.com')).toBe('github.com')
    expect(hostOfUrl('https://www.GitHub.com/login?x=1')).toBe('github.com')
    expect(hostOfUrl('localhost:3000')).toBe('localhost')
  })

  it('refuses what is not a site', () => {
    expect(hostOfUrl('')).toBeNull()
    expect(hostOfUrl('notes')).toBeNull()
    expect(hostOfUrl('file:///etc/passwd')).toBeNull()
    expect(hostOfUrl('javascript:alert(1)')).toBeNull()
  })
})

describe('siteMatches', () => {
  it('lets a secret onto its site and its subdomains only', () => {
    const urls = ['https://google.com']

    expect(siteMatches(urls, 'https://accounts.google.com/signin')).toBe(true)
    expect(siteMatches(urls, 'https://google.com/')).toBe(true)
    expect(siteMatches(urls, 'https://google.com.evil.io/')).toBe(false)
    expect(siteMatches(urls, 'https://notgoogle.com/')).toBe(false)
    expect(siteMatches(urls, 'chrome://settings')).toBe(false)
  })

  it('lets an entry without sites go anywhere', () => {
    expect(siteMatches([], 'https://example.org')).toBe(true)
    expect(siteMatches(['not a site'], 'https://example.org')).toBe(true)
  })
})

describe('generatePassword', () => {
  const counter = () => {
    let next = 0

    return (below: number) => {
      next = (next * 7 + 3) % 1_000_003

      return next % below
    }
  }

  it('has the asked length and a sign of every chosen set', () => {
    const password = generatePassword({ length: 24, digits: true, symbols: true }, counter())

    expect(password).toHaveLength(24)
    expect(password).toMatch(/[a-z]/)
    expect(password).toMatch(/[A-Z]/)
    expect(password).toMatch(/[2-9]/)
    expect(password).toMatch(/[!#%*+\-=?@^_]/)
  })

  it('keeps the length within bounds and leaves out what is not chosen', () => {
    const password = generatePassword({ length: 2, digits: false, symbols: false }, counter())

    expect(password).toHaveLength(8)
    expect(password).toMatch(/^[a-zA-Z]+$/)
  })
})
