import { it, expect, describe } from 'vitest'

import type { TrackerCard } from '@shared/tracker'

import {
  CARD_STYLE,
  checkCardStyle,
  checkCommentStyle,
  checkSubtaskStyle,
} from './tracker-card-style'

/** Чем кончилось: слова отказа или «прошло». */
const said = (run: () => void): string => {
  try {
    run()

    return 'прошло'
  } catch (error) {
    return (error as Error).message
  }
}

const GOOD = `The test stand of the bank runs but does not see our system: three ports are closed.
Until they are open, no payment can be checked.

**Done when:** a test payment went through.

---

Ticket: BANK-46, https://jira.example.com/browse/BANK-46
> сделал задачу на стенд
- ports 9001-9003`

const card = (fields: Partial<TrackerCard>) =>
  ({ title: 'Old', subtitle: '', description: '', ...fields }) as TrackerCard

const newCard = (description: string) =>
  said(() => {
    checkCardStyle({ title: 'Open the ports of the stand', description })
  })

describe('вид карточки (ADR 0298)', () => {
  it('описание словами, ссылки и цитаты под чертой - проходит', () => {
    expect(newCard(GOOD)).toBe('прошло')
    expect(newCard('Поменять пароль учётки: старый истекает в пятницу.')).toBe('прошло')
    expect(newCard('**Цель:** вернуть вход в почту.')).toBe('прошло')
  })

  it.each([
    ['ссылка первой', 'https://app.notion.com/p/1\nТекущий прогон'],
    ['чужое сообщение', '> @Dmitry сделал задачу на стенд'],
    ['список шагов', '- открыть PR\n- влить'],
    ['нумерованный список', '1. открыть PR'],
    ['заголовок', '## Что сделать'],
    ['команда', '/rr-plan https://app.notion.com/p/1'],
    ['таблица', '| Тикет | Что |'],
  ])('описание начинается не словами: %s - отказ', (_name, text) => {
    expect(newCard(text)).toContain('not with words about the task')
  })

  it('ссылка или цитата выше черты - отказ, и в карточке совсем без черты', () => {
    const words = 'has a link or a quote above the line ---'

    expect(newCard('Починить вход, https://example.com/x')).toContain(words)
    expect(newCard('Починить вход.\n\n> не пускает\n\n---\n\nдетали')).toContain(words)
  })

  it('новая карточка без описания - отказ, у прежней поле можно не трогать', () => {
    expect(said(() => checkCardStyle({ title: 'Fix' }))).toContain('needs a description')
    expect(said(() => checkCardStyle({ title: 'Fix', description: '  ' }))).toContain(
      'needs a description',
    )
    expect(said(() => checkCardStyle({ title: 'Fix' }, card({})))).toBe('прошло')
  })

  it('заголовок и подзаголовок - до предела; длиннее - отказ с числами', () => {
    const at = (length: number, key: 'title' | 'subtitle') =>
      said(() => checkCardStyle({ title: 'Fix', description: 'Why', [key]: 'ы'.repeat(length) }))

    expect(at(CARD_STYLE.title, 'title')).toBe('прошло')
    expect(at(CARD_STYLE.title + 1, 'title')).toContain('title is 71 characters, up to 70')
    expect(at(CARD_STYLE.subtitle, 'subtitle')).toBe('прошло')
    expect(at(CARD_STYLE.subtitle + 1, 'subtitle')).toContain('up to 100')
  })

  it('у прежней карточки проверяется только то, что меняют', () => {
    const long = card({ title: 'x'.repeat(90), description: 'https://old.example.com' })

    expect(said(() => checkCardStyle({ done: true }, long))).toBe('прошло')
    // Модель прислала прежние поля вместе с новым подзаголовком - они не её вина.
    expect(
      said(() =>
        checkCardStyle(
          { title: long.title, description: long.description, subtitle: 'ждём ответа' },
          long,
        ),
      ),
    ).toBe('прошло')
    expect(said(() => checkCardStyle({ title: 'y'.repeat(90) }, long))).toContain('up to 70')
  })

  it('подзадача - шаг одной строкой', () => {
    expect(said(() => checkSubtaskStyle({ text: 'Открыть PR' }))).toBe('прошло')
    expect(said(() => checkSubtaskStyle({ done: true }))).toBe('прошло')
    expect(said(() => checkSubtaskStyle({ text: 'x'.repeat(121) }, 'add[0]'))).toMatch(
      /^add\[0\]: text is 121 characters, up to 120/,
    )
  })
})

describe('комментарий - одна мысль (ADR 0298)', () => {
  const comment = (text: string) => said(() => checkCommentStyle(text))

  it('короткая заметка, цитата сообщения целиком и один заголовок проходят', () => {
    expect(comment('Стенд поставлен и отвечает, вход работает через VPN.')).toBe('прошло')
    expect(comment(`Дима ответил:\n\n> ${'слово '.repeat(250)}`)).toBe('прошло')
    expect(comment('**Решено:** берём один сервер.\n\nПричина - порты.')).toBe('прошло')
    expect(comment('')).toBe('прошло')
  })

  it('отчёт длиннее предела - отказ и без единого заголовка', () => {
    expect(comment('слово '.repeat(220))).toContain('up to 600')
    expect(comment(`Дима ответил:\n> ${'слово '.repeat(400)}`)).toContain('up to 2000')
  })

  it('несколько заголовков - это несколько мыслей', () => {
    const words = 'several headings'

    expect(comment('**Сделано**\n- стенд\n\n**Осталось решить**\n- порты')).toContain(words)
    expect(comment('**Сделано:** стенд.\n**Находки:** порты.')).toContain(words)
    expect(comment('## Сделано\n\n## Риски')).toContain(words)
    // Заголовки чужого сообщения - его, а не наши.
    expect(comment('Паша прислал:\n> **Сделано**\n> **Осталось**')).toBe('прошло')
  })
})
