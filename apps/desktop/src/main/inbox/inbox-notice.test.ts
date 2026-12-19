import { homedir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import { DAY_MS, MINUTE_MS } from '@shared/time-units'

import { noticeOf, buttonsOf, parseWhen, NoticeError } from './inbox-notice'
import type { NoticeButton, NoticeTargets } from './inbox-notice'

const now = new Date(2026, 10, 16, 12, 0).getTime()

describe('parseWhen', () => {
  it('reads time without an offset as local time', () => {
    expect(parseWhen('2026-12-01T09:00', now)).toBe(new Date(2026, 11, 1, 9, 0).getTime())
    expect(parseWhen('2026-12-01 09:30', now)).toBe(new Date(2026, 11, 1, 9, 30).getTime())
  })

  it('respects an explicit offset', () => {
    expect(parseWhen('2026-12-01T09:00:00Z', now)).toBe(Date.UTC(2026, 11, 1, 9, 0))
  })

  it('takes empty and just-now as now', () => {
    expect(parseWhen('', now)).toBe(0)
    expect(parseWhen(new Date(now - MINUTE_MS).toISOString(), now)).toBe(0)
  })

  it('refuses a date without time and a day or hour that does not exist', () => {
    expect(() => parseWhen('2026-12-01', now)).toThrow(NoticeError)
    expect(() => parseWhen('2027-02-30T09:00', now)).toThrow(NoticeError)
    expect(() => parseWhen('2026-12-01T24:00', now)).toThrow(NoticeError)
  })

  it('refuses the past, far future and garbage', () => {
    expect(() => parseWhen(new Date(now - DAY_MS).toISOString(), now)).toThrow(NoticeError)
    expect(() => parseWhen(new Date(now + 400 * DAY_MS).toISOString(), now)).toThrow(NoticeError)
    expect(() => parseWhen('tomorrow morning', now)).toThrow(NoticeError)
  })
})

/** Кнопка от модели без цели run. */
const button = (patch: Pick<NoticeButton, 'label' | 'type' | 'value'>): NoticeButton => ({
  task: '',
  card: '',
  ...patch,
})

/** Цели кнопок у проекта уведомления: задание t1 и карточка #12 (id c12). */
const TARGETS: NoticeTargets = {
  task: (taskId) => taskId === 't1',
  card: (reference) =>
    reference === '#12' || reference === 'aw://tracker/card/c12' ? 'c12' : null,
}

describe('buttonsOf', () => {
  it('makes the first button the main one and expands ~ in paths', () => {
    const [open, done] = buttonsOf(
      [
        button({ label: 'Open invoice', type: 'open', value: '~/Downloads/invoice.pdf' }),
        button({ label: 'Done', type: 'dismiss', value: '' }),
      ],
      false,
      TARGETS,
    )

    expect(open).toMatchObject({
      id: 'b0',
      kind: 'open',
      primary: true,
      value: join(homedir(), 'Downloads/invoice.pdf'),
    })
    expect(done).toMatchObject({ id: 'b1', kind: 'dismiss', primary: false })
  })

  it('refuses a reply button where nothing can hear it', () => {
    expect(() =>
      buttonsOf([button({ label: 'Yes', type: 'reply', value: '' })], false, TARGETS),
    ).toThrow(NoticeError)
    expect(
      buttonsOf([button({ label: 'Yes', type: 'reply', value: '' })], true, TARGETS)[0]?.kind,
    ).toBe('reply')
  })

  it('refuses a relative path, an empty label and too many buttons', () => {
    expect(() =>
      buttonsOf([button({ label: 'Open', type: 'open', value: 'invoice.pdf' })], true, TARGETS),
    ).toThrow(NoticeError)
    expect(() =>
      buttonsOf([button({ label: ' ', type: 'dismiss', value: '' })], true, TARGETS),
    ).toThrow(NoticeError)
    expect(() =>
      buttonsOf(
        Array.from({ length: 5 }, () => button({ label: 'x', type: 'dismiss', value: '' })),
        true,
        TARGETS,
      ),
    ).toThrow(NoticeError)
  })
})

describe('noticeOf', () => {
  it('needs a title and keeps the body as written', () => {
    expect(() =>
      noticeOf(
        { title: '', body: '', level: 'normal', at: '', buttons: [], key: '' },
        true,
        TARGETS,
        now,
      ),
    ).toThrow(NoticeError)

    expect(
      noticeOf(
        {
          title: '  Invoice\nready ',
          body: '**#12**',
          level: 'attention',
          at: '',
          buttons: [],
          key: '',
        },
        true,
        TARGETS,
        now,
      ),
    ).toMatchObject({ title: 'Invoice ready', body: '**#12**', tone: 'attention', deliverAt: 0 })
  })
})

describe('buttonsOf - run and card (ADR 0243)', () => {
  it('run starts a task of this project with the words the press carries', () => {
    const [run] = buttonsOf(
      [{ label: 'Send it', type: 'run', value: 'Send draft 2 to Anna', task: 't1', card: '' }],
      false,
      TARGETS,
    )

    expect(run).toMatchObject({
      kind: 'run',
      run: { kind: 'task', taskId: 't1', text: 'Send draft 2 to Anna' },
    })
  })

  it('run sends a tracker card of this project to its queue', () => {
    const [run] = buttonsOf(
      [{ label: 'Queue it', type: 'run', value: '', task: '', card: '#12' }],
      false,
      TARGETS,
    )

    expect(run).toMatchObject({ kind: 'run', run: { kind: 'card', cardId: 'c12' } })
  })

  it('run refuses a task or card of another project and needs exactly one target', () => {
    const run = (task: string, card: string) =>
      buttonsOf([{ label: 'Go', type: 'run', value: '', task, card }], false, TARGETS)

    expect(() => run('t9', '')).toThrow(NoticeError)
    expect(() => run('', '#99')).toThrow(NoticeError)
    expect(() => run('', '')).toThrow(NoticeError)
    expect(() => run('t1', '#12')).toThrow(NoticeError)
  })

  it('open takes a tracker card by number or link and keeps it as a link', () => {
    const [byNumber, byLink] = buttonsOf(
      [
        button({ label: 'Card', type: 'open', value: '#12' }),
        button({ label: 'Card', type: 'open', value: 'aw://tracker/card/c12' }),
      ],
      false,
      TARGETS,
    )

    expect(byNumber?.value).toBe('aw://tracker/card/c12')
    expect(byLink?.value).toBe('aw://tracker/card/c12')
    expect(() =>
      buttonsOf([button({ label: 'Card', type: 'open', value: '#99' })], false, TARGETS),
    ).toThrow(NoticeError)
  })
})

describe('noticeOf - key and level (ADR 0243)', () => {
  it('quiet is a plain tone without banner, the key is one line', () => {
    expect(
      noticeOf(
        { title: 'Digest', body: '', level: 'quiet', at: '', buttons: [], key: ' teams\ndigest ' },
        true,
        TARGETS,
        now,
      ),
    ).toMatchObject({ tone: 'info', quiet: true, key: 'teams digest' })
    expect(
      noticeOf(
        { title: 'Digest', body: '', level: 'normal', at: '', buttons: [], key: '' },
        true,
        TARGETS,
        now,
      ),
    ).toMatchObject({ tone: 'info', quiet: false, key: '' })
  })
})
