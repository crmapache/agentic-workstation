import { it, expect, describe } from 'vitest'

import { AiRuns } from './ai-runs'

describe('отмена прогона модели', () => {
  const runs = () => {
    const stopped: string[] = []

    return { stopped, book: new AiRuns<string>((handle) => stopped.push(handle)) }
  }

  it('отмена до старта помнится, и прогон не стартует', () => {
    const { stopped, book } = runs()

    book.asked('r1')
    expect(book.cancel('r1')).toBe(true)
    expect(book.isCancelled('r1')).toBe(true)
    book.started('r1', 'process')
    expect(stopped).toEqual(['process'])
    expect(book.finished('r1')).toBe(true)
    expect(book.size).toBe(0)
  })

  it('отмена после старта гасит процесс', () => {
    const { stopped, book } = runs()

    book.asked('r1')
    book.started('r1', 'process')
    book.cancel('r1')
    expect(stopped).toEqual(['process'])
  })

  it('процесс, пришедший к забытому запросу, гасится на приёме', () => {
    const { stopped, book } = runs()

    book.started('nobody', 'late')
    expect(stopped).toEqual(['late'])
  })

  it('прогон, кончившийся сам, забывается, и его итог - новость', () => {
    const { stopped, book } = runs()

    book.asked('r1')
    book.started('r1', 'process')
    expect(book.finished('r1')).toBe(false)
    expect(book.size).toBe(0)
    expect(stopped).toEqual([])
  })

  it('отмена незаданного запроса - ничто', () => {
    expect(runs().book.cancel('nobody')).toBe(false)
  })
})
