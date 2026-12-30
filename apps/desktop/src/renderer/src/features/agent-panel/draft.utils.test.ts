import { it, expect, describe } from 'vitest'

import type { DraftToken } from '@shared/message-draft'
import { noticeReferenceText, meetingReferenceText } from '@shared/message-markup'
import { cardChip, groupChip, CARD_CLOSE_NOTE, GROUP_REFERENCE_NOTE } from '@shared/tracker-link'

import { chipLabel, chipTitle, collapsesPaste, truncateMiddle } from './chips.utils'
import {
  clipboardHtml,
  clipboardTextOf,
  clipboardTokens,
  clipboardPictures,
} from './draft-clipboard.utils'
import {
  appendChip,
  appendLine,
  tokensText,
  composePrompt,
  messageDraftOf,
  projectDraftKey,
  imageAttachments,
  trimTrailingSpace,
} from './draft.utils'
import { missesPictures } from './field-clipboard.utils'
import { replayedDraft } from './message-replay.utils'

const PNG = 'data:image/png;base64,AAAA'

const tokens: DraftToken[] = [
  { kind: 'chip', chip: { kind: 'cmd', value: 'review' } },
  { kind: 'text', value: ' look at ' },
  { kind: 'chip', chip: { kind: 'file', value: 'src/a.ts' } },
  { kind: 'text', value: ' and ' },
  { kind: 'chip', chip: { kind: 'img', value: 'Image #9', data: PNG, path: '/tmp/p.png' } },
  { kind: 'text', value: ' ' },
  { kind: 'chip', chip: { kind: 'ref', value: 'b.ts', range: 'L2-L4' } },
  { kind: 'chip', chip: { kind: 'paste', value: 'pasted', text: 'line 1\nline 2' } },
  { kind: 'chip', chip: { kind: 'quote', value: 'ref1', text: 'said', source: 'a1:0' } },
]

describe('черновик для модели', () => {
  it('вложения на своих местах, картинки пронумерованы с начала разговора', () => {
    expect(tokensText(tokens, 2)).toBe(
      '/review look at @src/a.ts and [Image #3] @b.ts (L2-L4)line 1\nline 2"said"',
    )
  })

  it('цитаты строками сверху, пустой хвост не уходит', () => {
    expect(
      composePrompt(
        { tokens: [{ kind: 'text', value: 'why?\n\n' }], quotes: [{ id: 'q', text: 'x = 1' }] },
        0,
      ),
    ).toBe('> x = 1\nwhy?')
    expect(
      trimTrailingSpace([
        { kind: 'text', value: 'a ' },
        { kind: 'text', value: '\n ' },
      ]),
    ).toEqual([{ kind: 'text', value: 'a' }])
  })

  it('байты картинок - вложением, в куски для ленты не едут', () => {
    expect(imageAttachments(tokens)).toEqual([{ mediaType: 'image/png', data: 'AAAA' }])
    expect(JSON.stringify(messageDraftOf({ tokens, quotes: [] }))).not.toContain('AAAA')
  })

  it('кусок файла из редактора - строки и ровно выделенный текст блоком кода', () => {
    const snippet: DraftToken[] = [
      { kind: 'text', value: 'why ' },
      { kind: 'chip', chip: { kind: 'ref', value: 'a.md', range: 'L3', text: 'say "hi" ```x```' } },
      { kind: 'text', value: ' here' },
    ]
    const sent = tokensText(snippet, 0)

    expect(sent).toBe('why @a.md (L3):\n````\nsay "hi" ```x```\n````\n here')
    expect(replayedDraft(sent).tokens).toEqual(snippet)
  })

  it('карточка трекера - ссылка, текст карточки и слова «сделал - закрой» в теге, из транскрипта - снова чип', () => {
    const card = cardChip({
      id: 'c-1',
      number: 12,
      title: 'Fix the warning',
      subtitle: '',
      description: 'See "the log" at @src/a.ts\n```sh\nnpm test\n```',
    })
    const sent: DraftToken[] = [
      { kind: 'chip', chip: card },
      { kind: 'text', value: 'start with tests' },
    ]
    const text = tokensText(sent, 0)

    expect(text).toBe(
      `<tracker-card link="aw://tracker/card/c-1">\n#12 Fix the warning\n\nSee "the log" at @src/a.ts\n\`\`\`sh\nnpm test\n\`\`\`\n\n${CARD_CLOSE_NOTE}\n</tracker-card>\nstart with tests`,
    )
    expect(replayedDraft(text, ['the log is long enough to be a quotation here']).tokens).toEqual(
      sent,
    )
  })

  it('группа трекера (ADR 0230) - ссылка, слова «вся группа» и задачи в теге; из транскрипта - снова чип', () => {
    const group = groupChip({
      id: 'g-1',
      title: 'Thursday',
      tasks: [
        {
          id: 'a',
          number: 7,
          title: 'Build',
          done: true,
          doing: false,
          blockers: [],
          obstacles: [],
          subtasks: [],
        },
        {
          id: 'b',
          number: 8,
          title: 'Check',
          done: false,
          doing: false,
          blockers: [{ id: 'x', number: 3, title: 'Review', done: false, queueId: null }],
          obstacles: [],
          subtasks: [],
        },
      ],
    })
    const sent: DraftToken[] = [
      { kind: 'chip', chip: group },
      { kind: 'text', value: 'what is left?' },
    ]
    const text = tokensText(sent, 0)

    expect(text).toBe(
      [
        '<tracker-group link="aw://tracker/group/g-1">',
        GROUP_REFERENCE_NOTE,
        'Thursday · 2 tasks',
        '#7 Build - done - aw://tracker/card/a',
        '#8 Check - waits for #3 Review - aw://tracker/card/b',
        '</tracker-group>',
        'what is left?',
      ].join('\n'),
    )
    expect(chipLabel(group)).toBe('Thursday · 2 tasks')
    expect(replayedDraft(text).tokens).toEqual(sent)
    expect(clipboardTextOf([{ kind: 'chip', chip: group }])).toBe('aw://tracker/group/g-1')
  })

  it('накладка звонков - разбор в теге с ключом, из транскрипта - снова чип с подписью', () => {
    const overlap = {
      kind: 'overlap' as const,
      value: 'standup@29 & "review"@30',
      text: 'Overlap: Standup / Review\n\nTwo of my calls overlap.',
    }
    const sent: DraftToken[] = [
      { kind: 'chip', chip: overlap },
      { kind: 'text', value: 'the client call matters more' },
    ]
    const text = tokensText(sent, 0)

    expect(text).toContain('<calendar-overlap key="standup%4029%20%26%20%22review%22%4030">')
    expect(replayedDraft(text).tokens).toEqual(sent)
    expect(chipLabel(overlap)).toBe('Overlap: Standup / Review')
    expect(clipboardTextOf([{ kind: 'chip', chip: overlap }])).toBe(overlap.text)
  })

  it('уведомление (ADR 0256) - ссылка и снимок в теге; из транскрипта и буфера - снова чип', () => {
    const notice = {
      kind: 'notice' as const,
      value: 'n-1',
      text: 'Draft for Anna\nKind: message\n\nText:\nShe said "see @src/a.ts (L1-L2)" and\n> quoted',
    }
    const sent: DraftToken[] = [
      { kind: 'chip', chip: notice },
      { kind: 'text', value: 'what was it?' },
    ]
    const text = tokensText(sent, 0)

    expect(text).toBe(`${noticeReferenceText(notice)}what was it?`)
    expect(replayedDraft(text).tokens).toEqual(sent)
    expect(clipboardTokens(clipboardHtml(sent))).toEqual(sent)
    expect(clipboardTextOf([{ kind: 'chip', chip: notice }])).toBe('aw://notification/n-1')
    expect(chipLabel(notice)).toBe('Draft for Anna')
    expect(chipTitle(notice)).toContain('Kind: message')
    expect(messageDraftOf({ tokens: sent, quotes: [] }).tokens).toEqual(sent)
  })

  it('встреча календаря (ADR 0258) - ссылка и снимок в теге; из транскрипта и буфера - снова чип', () => {
    const meeting = {
      kind: 'meeting' as const,
      value: 'src|max@example.com/abc_1|',
      text: 'Standup "daily"\nWhen: Mon, Dec 21, 2026\nWhere: @office',
    }
    const sent: DraftToken[] = [
      { kind: 'chip', chip: meeting },
      { kind: 'text', value: 'what do I prepare?' },
    ]
    const text = tokensText(sent, 0)

    expect(text).toBe(`${meetingReferenceText(meeting)}what do I prepare?`)
    expect(replayedDraft(text).tokens).toEqual(sent)
    expect(clipboardTokens(clipboardHtml(sent))).toEqual(sent)
    expect(clipboardTextOf([{ kind: 'chip', chip: meeting }])).toBe(
      'aw://calendar/meeting/src%7Cmax%40example.com%2Fabc_1%7C',
    )
    expect(chipLabel(meeting)).toBe('Standup "daily"')
    expect(chipTitle(meeting)).toContain('When: Mon')
  })

  it('тег внутри описания карточки - её текст, а не второй чип', () => {
    const card = {
      kind: 'card' as const,
      value: 'c-1',
      text: `#1 Fix\n${noticeReferenceText({ kind: 'notice', value: 'n-1', text: 'Draft' })}end`,
    }

    expect(replayedDraft(tokensText([{ kind: 'chip', chip: card }], 0)).tokens).toEqual([
      { kind: 'chip', chip: card },
    ])
  })

  it('чип в конец - с пробелами, чтобы не слипся со словом', () => {
    expect(appendChip([{ kind: 'text', value: 'see' }], { kind: 'quote', value: 'ref1' })).toEqual([
      { kind: 'text', value: 'see' },
      { kind: 'text', value: ' ' },
      { kind: 'chip', chip: { kind: 'quote', value: 'ref1' } },
      { kind: 'text', value: ' ' },
    ])
  })

  it('кусок своей строкой: перенос перед ним - только если строка начата', () => {
    const chip = { kind: 'quote', value: 'ref1', text: 'Release now?' } as const
    const line: DraftToken[] = [
      { kind: 'chip', chip },
      { kind: 'text', value: ' +' },
    ]
    const sent = (tokens: DraftToken[]) => tokensText(appendLine(tokens, line))

    expect(sent([])).toBe('"Release now?" +')
    expect(sent([{ kind: 'text', value: 'see' }])).toBe('see\n"Release now?" +')
    expect(sent([{ kind: 'text', value: 'see\n' }])).toBe('see\n"Release now?" +')
    expect(sent([{ kind: 'chip', chip }])).toBe('"Release now?"\n"Release now?" +')
    expect(sent(line)).toBe('"Release now?" +\n"Release now?" +')
  })
})

describe('чипы', () => {
  it('подпись - имя файла, длинное режется посередине, подсказка - только у обрезанного', () => {
    expect(chipLabel({ kind: 'file', value: 'src/deep/a.ts' })).toBe('a.ts')
    expect(chipTitle({ kind: 'file', value: 'src/deep/a.ts' })).toBe('')
    expect(truncateMiddle('a-very-long-file-name-that-goes-on.tsx')).toHaveLength(28)
    expect(chipTitle({ kind: 'file', value: 'x/a-very-long-file-name-that-goes-on.tsx' })).toBe(
      'x/a-very-long-file-name-that-goes-on.tsx',
    )
  })

  it('у карточки - заголовок, длинный режется в конце; подсказка - начало текста', () => {
    const card = cardChip({
      id: 'c-1',
      number: null,
      title: 'Find out why the Runner drops the first stage of the run',
      subtitle: 'Runner',
      description: '',
    })

    expect(chipLabel(card)).toBe('Find out why the Runner drops the f…')
    expect(chipTitle(card)).toBe('Find out why the Runner drops the first stage of the run\nRunner')
  })

  it('вставка сворачивается по строкам, «никогда» - кроме огромной', () => {
    expect(collapsesPaste('a\nb', 2)).toBe(true)
    expect(collapsesPaste('one line', 2)).toBe(false)
    expect(collapsesPaste('one long line', 2, 3)).toBe(true)
    expect(collapsesPaste('a\nb\nc', 0)).toBe(false)
    expect(collapsesPaste('x'.repeat(100_001), 0)).toBe(true)
  })
})

describe('буфер обмена', () => {
  it('в тексте - пути, в html - куски, которые возвращаются живыми', () => {
    expect(clipboardTextOf(tokens)).toBe(
      '/review look at src/a.ts and /tmp/p.png b.ts (L2-L4)line 1\nline 2said',
    )
    expect(clipboardTokens(clipboardHtml(tokens))).toEqual(tokens)
    expect(clipboardTokens('<b>someone else</b>')).toBeNull()
  })

  it('картинка отправленного сообщения едет местом в журнале, чужое и битое место - прочь', () => {
    const sent: DraftToken[] = [
      { kind: 'chip', chip: { kind: 'img', value: 'Image #1', path: '/tmp/p.png' } },
      { kind: 'text', value: ' look' },
      { kind: 'chip', chip: { kind: 'img', value: 'Image #2', data: PNG } },
    ]
    const place = { provider: 'codex', conversationId: 'c1', messageId: 'u1', image: 0 } as const
    const html = clipboardHtml(sent, [
      { at: 0, ...place },
      // Не картинка без байтов, неизвестный провайдер, пустое сообщение - не места.
      { at: 1, ...place },
      { at: 2, ...place },
      { at: 0, ...place, provider: 'someone' as 'codex' },
      { at: 0, ...place, messageId: '' },
    ])

    expect(clipboardTokens(html)).toEqual(sent)
    expect(clipboardPictures(html, sent)).toEqual([{ at: 0, ...place }])
    expect(clipboardPictures(clipboardHtml(sent), sent)).toEqual([])
    // Без байтов картинка ушла бы модели «@Image #1» - вставка достаёт байты.
    expect(missesPictures(sent)).toBe(true)
    expect(missesPictures(tokens)).toBe(false)
  })

  it('карточка в тексте буфера - ссылка на неё', () => {
    const card = cardChip({ id: 'c-1', number: null, title: 'Fix', subtitle: '', description: '' })

    expect(clipboardTextOf([{ kind: 'chip', chip: card }])).toBe('aw://tracker/card/c-1')
  })
})

describe('черновик проекта без вкладок', () => {
  it('у Claude - путь проекта, как было; у другого провайдера - свой', () => {
    expect(projectDraftKey('claude', '/p')).toBe('/p')
    expect(projectDraftKey('codex', '/p')).toBe('codex:/p')
  })
})
