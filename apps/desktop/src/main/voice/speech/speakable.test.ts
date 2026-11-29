import { it, expect, describe } from 'vitest'

import { SentenceFeed } from './sentence-feed'
import { settledEnd, speakableSentences } from './speakable'

describe('speakableSentences', () => {
  it('drops code blocks, tables, links and markup', () => {
    const text = [
      '## Done',
      'I fixed **the bug** in `pnpm` setup. See [the docs](https://example.com) or https://x.dev.',
      '```ts',
      'const a = 1',
      '```',
      '| a | b |',
      '| - | - |',
      '- first item',
      '- second item.',
      'The path `apps/desktop/src/main/voice/speech/speakable.ts` is new.',
    ].join('\n')

    expect(speakableSentences(text)).toEqual([
      'Done.',
      'I fixed the bug in pnpm setup.',
      'See the docs or.',
      'first item.',
      'second item.',
      'The path is new.',
    ])
  })

  // ADR 0141: без знака в конце Flux тянет интонацию дальше - заголовок и пункт становятся фразой.
  it('ends every spoken line as a sentence, keeping its own mark', () => {
    expect(
      speakableSentences('## Итог\n- Готово\n- Что дальше?\nСмотри: «Готово»\nДальше:\nПотом'),
    ).toEqual(['Итог.', 'Готово.', 'Что дальше?', 'Смотри: «Готово».', 'Дальше:', 'Потом.'])
  })

  it('says abbreviations as words and does not cut a sentence at them', () => {
    expect(
      speakableSentences('Проверь сборку, т. е. тесты, и т. д. Потом т.к. это важно, выпуск.'),
    ).toEqual(['Проверь сборку, то есть тесты, и так далее.', 'Потом так как это важно, выпуск.'])
    expect(
      speakableSentences('Use a short name, i.e. one word, vs. a long one, e.g. «x».'),
    ).toEqual(['Use a short name, that is one word, versus a long one, for example «x».'])
    expect(
      speakableSentences('Usa un nombre corto, p. ej. una palabra. Revisa la build, etc.'),
    ).toEqual(['Usa un nombre corto, por ejemplo una palabra.', 'Revisa la build, etc.'])
  })

  it('ends a sentence at a single letter that is not a piece of an abbreviation', () => {
    expect(speakableSentences('Выбираю вариант А. Теперь жму Save.')).toEqual([
      'Выбираю вариант А.',
      'Теперь жму Save.',
    ])
    expect(speakableSentences('Проверь, т. к. Deepgram не читает SSML.')).toEqual([
      'Проверь, так как Deepgram не читает SSML.',
    ])
  })

  it('does not split a number with a dot inside', () => {
    expect(speakableSentences('Version 2.1 is out. Next one!')).toEqual([
      'Version 2.1 is out.',
      'Next one!',
    ])
  })

  it('ends with a period a last line that led to code', () => {
    expect(speakableSentences('Запусти так:\n```\nls -la\n```')).toEqual(['Запусти так.'])
    expect(speakableSentences('Вот что сделал:\n- поправил вход')).toEqual([
      'Вот что сделал:',
      'поправил вход.',
    ])
  })

  it('keeps the end of a sentence that closes with a link', () => {
    expect(speakableSentences('Read https://x.dev/a. Then go on')).toEqual(['Read.', 'Then go on.'])
  })
})

describe('settledEnd', () => {
  it('stops after the last finished sentence', () => {
    const text = 'One. Two is still'

    expect(text.slice(0, settledEnd(text))).toBe('One.')
  })

  it('does not settle at the dot of an abbreviation', () => {
    const text = 'Сделал сборку, т. е. тесты'

    expect(text.slice(0, settledEnd(text))).toBe('')
    expect(settledEnd('Сделал всё, т. е. тесты. Дальше')).toBe('Сделал всё, т. е. тесты.'.length)
  })

  it('waits for an open code block to close', () => {
    const text = 'Here it is.\n```\ncode. more.\n'

    expect(text.slice(0, settledEnd(text))).toBe('Here it is.\n')
  })
})

describe('SentenceFeed', () => {
  it('gives each finished sentence once while the answer grows', () => {
    const feed = new SentenceFeed()

    expect(feed.take('Hello', true)).toEqual([])
    expect(feed.take('Hello there. How', true)).toEqual(['Hello there.'])
    expect(feed.take('Hello there. How are you? I', true)).toEqual(['How are you?'])
    expect(feed.take('Hello there. How are you? I am fine', false)).toEqual(['I am fine.'])
    expect(feed.take('Hello there. How are you? I am fine', false)).toEqual([])
  })

  it('holds a line with a colon until it is known what follows', () => {
    const feed = new SentenceFeed()

    expect(feed.take('Вот что сделал:\n', true)).toEqual([])
    expect(feed.take('Вот что сделал:\n- поправил вход\n', true)).toEqual([
      'Вот что сделал:',
      'поправил вход.',
    ])
  })

  it('speaks after a code block once it closes', () => {
    const feed = new SentenceFeed()

    // Строка с двоеточием ждёт, что за ней: дальше слова - она звучит с ними, как есть.
    expect(feed.take('Run this:\n```\nls -la. x\n', true)).toEqual([])
    expect(feed.take('Run this:\n```\nls -la. x\n```\nThen check. ', true)).toEqual([
      'Run this:',
      'Then check.',
    ])
  })

  it('starts over when the text is rewritten', () => {
    const feed = new SentenceFeed()

    feed.take('First. Second. ', true)
    expect(feed.take('Other. ', true)).toEqual(['Other.'])
  })
})
