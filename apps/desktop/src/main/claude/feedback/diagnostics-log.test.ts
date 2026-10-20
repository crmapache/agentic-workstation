import { it, expect, describe } from 'vitest'

import { scrubPrivate, DiagnosticsLog } from './diagnostics-log'
import { DIAGNOSTICS_KEPT, DIAGNOSTICS_MAX_TEXT } from './feedback.constants'

const FACTS = { home: '/Users/maksim', user: 'maksim' }
const scrub = (text: string) => scrubPrivate(text, FACTS)

describe('журнал диагностики', () => {
  it('путь в чужом тексте - хэшем, строка и столбец остаются', () => {
    const line = scrub('Error at /Users/maksim/app/dist/index.js:12:5 while loading')

    expect(line).toMatch(/^Error at path:[\w-]{6}:12:5 while loading$/)
  })

  it('все способы написать путь: file://, диск, ~/, обратные слеши', () => {
    for (const path of [
      'file:///Users/maksim/a/b.js',
      'C:/Users/maksim/a.txt',
      'C:\\Users\\maksim\\a.txt',
      '~/projects/secret/x.ts',
    ]) {
      expect(scrub(`see ${path} now`)).toMatch(/^see path:[\w-]{6} now$/)
    }
  })

  it('адрес сайта и одиночный сегмент не трогаются', () => {
    expect(scrub('GET https://api.example.com/v1/agent failed')).toBe(
      'GET https://api.example.com/v1/agent failed',
    )
    expect(scrub('cwd is /app')).toBe('cwd is /app')
  })

  it('имя пользователя вне пути - словом целиком', () => {
    expect(scrub('permission denied for user maksim')).toBe('permission denied for user <user>')
    expect(scrubPrivate('max_tokens reached', { home: '/Users/max', user: 'max' })).toBe(
      'max_tokens reached',
    )
  })

  it('держит последние строки и режет длинные', () => {
    const log = new DiagnosticsLog((text) => text)

    for (let index = 0; index < DIAGNOSTICS_KEPT + 5; index += 1) log.note('cli', `line ${index}`)

    log.note('stderr', 'x'.repeat(DIAGNOSTICS_MAX_TEXT * 2))
    log.note('stderr', '   ')

    const tail = log.tail()

    expect(tail).toHaveLength(DIAGNOSTICS_KEPT)
    expect(tail[0]?.text).toBe('line 6')
    expect(tail.at(-1)?.text).toHaveLength(DIAGNOSTICS_MAX_TEXT)
  })

  it('вычищает до обрезки: путь в конце длинной строки не уходит наполовину', () => {
    const log = new DiagnosticsLog(scrub)

    log.note('stderr', `${'y'.repeat(DIAGNOSTICS_MAX_TEXT - 20)} /Users/maksim/a/very/long/path.ts`)

    expect(log.tail()[0]?.text).not.toContain('maksim')
  })
})
