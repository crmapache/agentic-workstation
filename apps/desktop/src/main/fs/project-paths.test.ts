import { it, expect, describe } from 'vitest'

import { escapesRoot, windowPathInside, resolveInsideRoot } from './project-paths'

describe('resolveInsideRoot', () => {
  const root = '/Users/max/project'

  it('корень и вложенные пути - внутри', () => {
    expect(resolveInsideRoot(root, '')).toBe(root)
    expect(resolveInsideRoot(root, 'src/main')).toBe('/Users/max/project/src/main')
  })

  it('выход наверх и абсолютные пути - снаружи', () => {
    expect(resolveInsideRoot(root, '..')).toBeNull()
    expect(resolveInsideRoot(root, '../other')).toBeNull()
    expect(resolveInsideRoot(root, 'src/../../other')).toBeNull()
    expect(resolveInsideRoot(root, '/etc')).toBeNull()
  })

  it('папка, чьё имя начинается с двух точек, - внутри', () => {
    expect(resolveInsideRoot(root, '..cache')).toBe('/Users/max/project/..cache')
  })

  it('соседняя папка с тем же префиксом - снаружи', () => {
    expect(resolveInsideRoot(root, '../project-copy')).toBeNull()
  })
})

describe('внутри ли проекта', () => {
  const root = '/Users/max/project'

  it('выход за корень - «..», «../...» и другой диск; «..cache» - имя внутри', () => {
    expect(escapesRoot('..')).toBe(true)
    expect(escapesRoot('../other')).toBe(true)
    expect(escapesRoot('/etc')).toBe(true)
    expect(escapesRoot('..cache')).toBe(false)
    expect(escapesRoot('src/a.ts')).toBe(false)
    expect(escapesRoot('')).toBe(false)
  })

  it('путь для окна - NFC через «/»; сам корень - только с allowRoot', () => {
    const nfd = `${root}/${'й'.normalize('NFD')}.md`

    expect(windowPathInside(root, nfd, { allowRoot: false })).toBe('й.md')
    expect(windowPathInside(root, `${root}/src/a.ts`, { allowRoot: false })).toBe('src/a.ts')
    expect(windowPathInside(root, root, { allowRoot: true })).toBe('')
    expect(windowPathInside(root, root, { allowRoot: false })).toBeNull()
    expect(windowPathInside(root, '/Users/max/project-copy/a.ts', { allowRoot: true })).toBeNull()
  })
})
