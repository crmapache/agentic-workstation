import { it, expect, describe } from 'vitest'

import { expandAbbreviations, endsWithAbbreviation } from './abbreviations'

describe('expandAbbreviations', () => {
  it('keeps the capital and the end of the sentence', () => {
    expect(expandAbbreviations('Т.е. всё. И т. п.')).toBe('То есть всё. И тому подобное.')
    // За «т. к.», «vs.», «p. ej.» заглавная - имя, а не новая фраза.
    expect(expandAbbreviations('Проверь, т. к. Deepgram не читает SSML.')).toBe(
      'Проверь, так как Deepgram не читает SSML.',
    )
    expect(expandAbbreviations('Claude vs. Codex is fair, e.g. Gmail.')).toBe(
      'Claude versus Codex is fair, for example Gmail.',
    )
    expect(expandAbbreviations('Тесты, в т. ч. новые, прошли.')).toBe(
      'Тесты, в том числе новые, прошли.',
    )
    expect(expandAbbreviations('Напр. так и т.д. Потом')).toBe('Например так и так далее. Потом')
  })

  it('leaves the middle of a word and etc. alone', () => {
    expect(expandAbbreviations('ст.е. Build, tests, etc. Then')).toBe(
      'ст.е. Build, tests, etc. Then',
    )
  })
})

describe('endsWithAbbreviation', () => {
  it('is a single letter or a known short word before the dot', () => {
    expect(endsWithAbbreviation('сборку, т')).toBe(true)
    expect(endsWithAbbreviation('Т')).toBe(true)
    expect(endsWithAbbreviation('вариант А')).toBe(false)
    expect(endsWithAbbreviation('like this, vs')).toBe(true)
    expect(endsWithAbbreviation('готово')).toBe(false)
    expect(endsWithAbbreviation('version 2')).toBe(false)
  })
})
