import { it, expect, describe } from 'vitest'

import { withCitationLinks } from './codex-citations'

/** Ответ Codex со ссылкой на книгу - как он пришёл в ленту владельца (2026-12-18). */
const ANSWER = [
  'В Excel добавил пояснения к шуткам и возможность отметить каждый вариант.',
  '',
  ':codex-file-citation{path="/Users/max/Downloads/outputs/arena-2tTH59KS/Arena.xlsx" artifact_kind="workbook" purpose="output"}',
  '',
  '**Все 80 замен**',
].join('\n')

describe('ссылки Codex на файлы в ответе (ADR 0250)', () => {
  it('директива - ссылкой Markdown: имя файла подписью, путь адресом', () => {
    expect(withCitationLinks(ANSWER, false)).toBe(
      [
        'В Excel добавил пояснения к шуткам и возможность отметить каждый вариант.',
        '',
        '[Arena.xlsx](</Users/max/Downloads/outputs/arena-2tTH59KS/Arena.xlsx>)',
        '',
        '**Все 80 замен**',
      ].join('\n'),
    )
  })

  it('посреди фразы, путь с пробелами и решёткой, место в файле - в подписи', () => {
    const said =
      'Срок - в :codex-file-citation{path="/Users/max/Downloads/Anexo # 3 Deel firmado.pdf" purpose="source" page_number="4"}, пункт 2.'

    expect(withCitationLinks(said, false)).toBe(
      'Срок - в [Anexo # 3 Deel firmado.pdf · p. 4](</Users/max/Downloads/Anexo # 3 Deel firmado.pdf>), пункт 2.',
    )
    expect(
      withCitationLinks(
        ':codex-file-citation{path="/m/Model.xlsx" sheet="Revenue Model" range="C27" purpose="source"}',
        false,
      ),
    ).toBe('[Model.xlsx · Revenue Model!C27](</m/Model.xlsx>)')
  })

  it('знаки разметки в имени экранируются, директива без пути пропадает', () => {
    expect(withCitationLinks(':codex-file-citation{path="/a/[draft]_v2.md"}', false)).toBe(
      '[\\[draft\\]\\_v2.md](</a/[draft]_v2.md>)',
    )
    expect(withCitationLinks('Готово :codex-file-citation{purpose="output"}', false)).toBe(
      'Готово ',
    )
  })

  it('пока ответ идёт, недописанная директива в конце не видна', () => {
    const cut = ANSWER.slice(0, ANSWER.indexOf('arena-2tTH59KS'))

    expect(withCitationLinks(cut, true)).toBe(
      'В Excel добавил пояснения к шуткам и возможность отметить каждый вариант.\n\n',
    )
    expect(withCitationLinks('Готово :codex-file-cita', true)).toBe('Готово :codex-file-cita')
    expect(withCitationLinks('Готово :codex-file-citation', true)).toBe('Готово ')
  })

  it('текст без директив не трогается', () => {
    expect(withCitationLinks('`a:b{c}` и :emoji{x}', false)).toBe('`a:b{c}` и :emoji{x}')
  })
})
