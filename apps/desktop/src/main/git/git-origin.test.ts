import { it, expect, describe } from 'vitest'

import { normalizeRemote } from './git-origin'

describe('адрес репозитория', () => {
  it('ssh, https и .git - один проект', () => {
    expect(normalizeRemote('git@github.com:Me/App.git')).toBe('github.com/me/app')
    expect(normalizeRemote('https://github.com/me/app')).toBe('github.com/me/app')
    expect(normalizeRemote('ssh://git@github.com/me/app.git/')).toBe('github.com/me/app')
    expect(normalizeRemote('  ')).toBeNull()
  })
})
