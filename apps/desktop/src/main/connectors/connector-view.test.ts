import { it, expect, describe } from 'vitest'

import { CONNECTOR_ALIAS_MAX, CONNECTOR_ALIASES_MAX } from '@shared/connector-aliases'
import { EVERYWHERE } from '@shared/connector-availability'
import { CONNECTOR_DESCRIPTION_MAX, CONNECTOR_INSTRUCTIONS_MAX } from '@shared/connectors'

import { GUARD_NOTES } from '../attachments/attachment-guide'
import type { StoredConnector } from './connector-store'
import { statusOf, connectorView, instructionsFor } from './connector-view'
import { isOpenFor, guardsSends, toolOpenFor, isCheckedSend } from './outbound-gate'
import { SEND_RULE } from './kinds/browser/browser-guide'
import { computerGuide, COMPUTER_GUIDE } from './kinds/computer/computer-guide'

const connector: StoredConnector = {
  id: 'a',
  kind: 'gmail',
  label: 'Work',
  typeId: null,
  description: '',
  aliases: [],
  serverName: 'gmail-work',
  url: null,
  auth: null,
  transport: null,
  command: null,
  spec: null,
  availability: EVERYWHERE,
  inProjects: {},
  account: 'me@work.com',
  enabled: true,
  toolOverrides: {},
  tools: [
    { name: 'search_threads', description: '', access: 'read' },
    { name: 'send_draft', description: '', access: 'outbound' },
  ],
}

const live = { signedIn: true, signingIn: false, failure: null }

/**
 * Сколько знаков пояснения сервера Claude Code отдаёт модели, остальное обрезает. Так режет 2.1.331,
 * версии 2.1.293 и раньше - на 2048 (ADR 0145).
 */
const CLAUDE_INSTRUCTIONS_MAX = 4096

describe('statusOf', () => {
  it('выключен - главнее всего, дальше вход, потом сбой', () => {
    expect(statusOf({ ...connector, enabled: false }, { ...live, signingIn: true })).toBe(
      'disabled',
    )
    expect(statusOf(connector, { ...live, signingIn: true })).toBe('signing-in')
    expect(statusOf(connector, { ...live, signedIn: false })).toBe('signed-out')
    expect(statusOf(connector, { ...live, failure: 'unreachable' })).toBe('failed')
    expect(statusOf(connector, live)).toBe('connected')
  })
})

describe('toolOpenFor', () => {
  it('отправка выключена, пока человек её не включил', () => {
    expect(toolOpenFor('outbound', undefined, null)).toBe(false)
    expect(toolOpenFor('outbound', true, null)).toBe(true)
    expect(toolOpenFor('read', false, null)).toBe(false)
  })

  it('у поручения отправка открыта правилом, кроме выключенной поштучно и черновиков', () => {
    expect(toolOpenFor('outbound', undefined, 'confirm')).toBe(true)
    expect(toolOpenFor('outbound', undefined, 'free')).toBe(true)
    expect(toolOpenFor('outbound', false, 'confirm')).toBe(false)
    expect(toolOpenFor('outbound', true, 'drafts')).toBe(false)
    expect(toolOpenFor('read', undefined, 'drafts')).toBe(true)
  })

  // ADR 0247: send со сверкой в чате открыт сам, выключить его может только человек поштучно.
  it('отправка со сверкой открыта в чате, у поручения - по его правилу', () => {
    expect(toolOpenFor('outbound', undefined, null, true)).toBe(true)
    expect(toolOpenFor('outbound', false, null, true)).toBe(false)
    expect(toolOpenFor('outbound', undefined, 'drafts', true)).toBe(false)
    expect(toolOpenFor('outbound', undefined, 'confirm', true)).toBe(true)
    expect(isCheckedSend('browser', 'send')).toBe(true)
    expect(isCheckedSend('browser', 'upload')).toBe(false)
    expect(isCheckedSend('gmail', 'send')).toBe(false)
  })

  // ADR 0302: в проекте с замком загрузка проверенного файла открыта сама, а его инструментов в
  // остальных проектах нет.
  it('инструменты проверенных файлов - только в проекте с замком', () => {
    const open = (kind: 'browser' | 'computer' | 'workstation', name: string, isGuarded: boolean) =>
      isOpenFor(
        { kind, toolOverrides: {} },
        { name, access: name === 'check_file' ? 'write' : 'outbound' },
        null,
        isGuarded,
      )

    expect(open('browser', 'upload', false)).toBe(false)
    expect(open('browser', 'upload', true)).toBe(true)
    expect(open('computer', 'attach_file', false)).toBe(false)
    expect(open('computer', 'attach_file', true)).toBe(true)
    expect(open('workstation', 'check_file', false)).toBe(false)
    expect(open('workstation', 'check_file', true)).toBe(true)
    expect(
      isOpenFor(
        { kind: 'browser', toolOverrides: {} },
        { name: 'upload', access: 'outbound' },
        'drafts',
        true,
      ),
    ).toBe(false)
  })

  it('код держит отправку только у поручения без человека', () => {
    expect(guardsSends(null)).toBe(false)
    expect(guardsSends(undefined)).toBe(false)
    expect(guardsSends('free')).toBe(false)
    expect(guardsSends('drafts')).toBe(true)
    expect(guardsSends('confirm')).toBe(true)
  })

  it('пояснение поручения говорит о подтверждении, а не о выключенной отправке', () => {
    const text = instructionsFor(connector, live, null, null, [], 'confirm')

    expect(text).toContain('waits for the user to confirm')
    expect(text).not.toContain('turned off by the user')
    expect(instructionsFor(connector, live, null, null, [], 'drafts')).toContain(
      'turned off by the user',
    )
  })
})

describe('connectorView', () => {
  it('отправка выключена, адрес своего MCP - как в реестре', () => {
    const view = connectorView({ ...connector, kind: 'mcp', url: 'https://x.dev/mcp' }, live, null)

    expect(view.url).toBe('https://x.dev/mcp')
    expect(view.description).toBe('')
    expect(view).toMatchObject({ typeId: null, name: null })
    expect(view.tools.map((tool) => tool.enabled)).toEqual([true, false])
  })
})

describe('instructionsFor', () => {
  it('говорит, чей ящик и что отправка выключена', () => {
    const text = instructionsFor(connector, live, null)

    expect(text).toContain('me@work.com')
    expect(text).toContain('prepare drafts')
  })

  // ADR 0240: у Browser выключенная загрузка - не «сообщения пишет человек»; строка - только про send.
  // ADR 0247: send со сверкой в чате открыт сам, выключенная загрузка - не «сообщения пишет человек».
  it('Browser: строка о выключенной отправке - по send, а не по загрузке', () => {
    const browser = {
      ...connector,
      kind: 'browser' as const,
      tools: [
        { name: 'upload', description: '', access: 'outbound' as const },
        { name: 'send', description: '', access: 'outbound' as const },
      ],
    }

    expect(instructionsFor(browser, live, null)).not.toContain('prepare drafts')
    expect(instructionsFor({ ...browser, toolOverrides: { send: false } }, live, null)).toContain(
      'prepare drafts',
    )
    // Поручение «только черновики» send не видит - строка есть.
    expect(instructionsFor(browser, live, null, null, [], 'drafts')).toContain('prepare drafts')
  })

  it('инструкции проекта и профиль Chrome - только в разговорах этого проекта', () => {
    const browser = {
      ...connector,
      kind: 'browser' as const,
      serverName: 'browser-chrome',
      account: null,
      inProjects: {
        '/p/improving': {
          instructions: 'Engage lives at engage.example',
          browserProfile: 'Improving',
        },
      },
    }
    const inProject = instructionsFor(browser, live, null, '/p/improving')

    expect(inProject).toContain('Chrome profile "Improving"')
    expect(inProject).toContain('in this project: Engage lives at engage.example')
    // Правила вкладок - у Browser всегда, а не только там, где сказано что-то своё.
    expect(instructionsFor(browser, live, null, '/p/other')).toContain('your own tab')
    expect(instructionsFor(browser, live, null, '/p/other')).not.toContain('Engage')
    expect(instructionsFor(browser, live, null, null)).not.toContain('Improving')
    // Профиль Chrome - только у браузера; выключенному коннектору инструкции не нужны.
    expect(
      instructionsFor({ ...browser, kind: 'gmail' as const }, live, null, '/p/improving'),
    ).not.toContain('Chrome profile')
    expect(
      instructionsFor({ ...browser, enabled: false }, live, null, '/p/improving'),
    ).not.toContain('Engage')
  })

  it('без входа - просит войти на виде Connectors', () => {
    expect(instructionsFor(connector, { ...live, signedIn: false }, null)).toContain(
      'not signed in',
    )
  })

  it('свой тип - по имени, «один раз» без подписи', () => {
    const playwright = {
      ...connector,
      kind: 'command' as const,
      label: '',
      serverName: 'playwright',
      account: null,
    }

    expect(instructionsFor(playwright, live, 'Playwright')).toMatch(
      /^Playwright \(MCP server\), connected through Agentic Workstation\./,
    )
    expect(instructionsFor({ ...playwright, enabled: false }, live, 'Playwright')).toContain(
      'Connectors → Playwright.',
    )
    expect(instructionsFor({ ...playwright, label: '1' }, live, 'Playwright')).toMatch(
      /^Playwright \(MCP server\) \("1"\)/,
    )
  })

  it('Browser: действовать на странице рукой, evaluate - только читать; выключенному - не надо', () => {
    const browser = { ...connector, kind: 'browser' as const, label: '', account: null, tools: [] }
    const text = instructionsFor(browser, live, null)

    expect(text).toMatch(/^the user's Chrome, connected through Agentic Workstation\.\n/)
    expect(text).toContain('Use evaluate only to read or compute')
    expect(instructionsFor({ ...browser, enabled: false }, live, null)).not.toContain('evaluate')
    expect(instructionsFor(connector, live, null)).not.toContain('evaluate')
  })

  it('Browser говорит о Computer Use, только когда он есть в проекте, и после слов человека', () => {
    const browser = {
      ...connector,
      kind: 'browser' as const,
      label: '',
      account: null,
      tools: [],
      description: 'Work profile only',
    }
    const alone = instructionsFor(browser, live, null, '/p', [])
    const withComputer = instructionsFor(browser, live, null, '/p', ['computer', 'gmail'])

    expect(alone).not.toContain('Computer Use')
    expect(withComputer).toContain('Computer Use connector (server computer)')
    expect(withComputer.indexOf('Work profile only')).toBeLessThan(
      withComputer.indexOf('Computer Use connector'),
    )
  })

  // ADR 0152: модель узнаёт коннектор по имени, которым его зовёт человек, в любом регистре.
  it('говорит модели зашитые и свои алиасы коннектора', () => {
    const ide = instructionsFor(
      { ...connector, kind: 'workstation', aliases: ['мастерская'] },
      live,
      null,
    )
    const computer = instructionsFor({ ...connector, kind: 'computer' }, live, null)
    const vault = instructionsFor({ ...connector, kind: 'vault' }, live, null)
    const gmail = instructionsFor({ ...connector, aliases: ['work mail'] }, live, null)

    expect(ide).toContain(
      'When the user says "IDE", "ADE", "AW" or "мастерская", in any letter case, they mean this connector.',
    )
    expect(computer).toContain('When the user says "CU", in any letter case')
    expect(vault).toContain('When the user says "V", in any letter case')
    expect(gmail).toContain('When the user says "work mail"')
    expect(instructionsFor(connector, live, null)).not.toContain('When the user says')
  })

  // Claude Code режет пояснение сервера до 4096 знаков: описание человека любой длины должно
  // доходить до модели целиком.
  it('Browser и Computer Use с описанием предельной длины укладываются в предел Claude Code', () => {
    const description = 'x'.repeat(CONNECTOR_DESCRIPTION_MAX)

    for (const kind of ['browser', 'computer'] as const) {
      const text = instructionsFor(
        { ...connector, kind, label: '', account: null, tools: [], description },
        live,
        null,
      )

      expect(text.length).toBeLessThanOrEqual(CLAUDE_INSTRUCTIONS_MAX)
      expect(text).toContain(description)
      // Правило сообщений людям (ADR 0095) - в пояснении обоих, а не только в описании type.
      expect(text).toMatch(/Messages to people: write paragraphs.*Shift\+(Enter|Return)/)
      // Правило клика (ADR 0119): кнопки, которые отправляют и отменяют, - по ref в Chrome и с
      // expect на компьютере; ответ сверить с намерением.
      expect(text).toMatch(
        kind === 'browser'
          ? /send, accept, decline, delete or pay: only by ref from a fresh snapshot; check the answer's clicked/
          : /Click buttons, menu items, links and fields with expect/,
      )
    }

    // Заметка о Computer Use (ADR 0162) идёт последней и первой ушла бы под нож: с ней Browser
    // тоже влезает целиком, а модель знает, что загрузку не отдают человеку.
    const withComputer = instructionsFor(
      { ...connector, kind: 'browser', label: '', account: null, tools: [], description },
      live,
      null,
      null,
      ['computer'],
    )

    expect(withComputer.length).toBeLessThanOrEqual(CLAUDE_INSTRUCTIONS_MAX)
    expect(withComputer).toContain(description)
    expect(withComputer).toMatch(/Never tell the user you can't/)
    expect(withComputer).toMatch(/click the page's upload button here/)

    // На Windows у Computer Use строкой больше - и она тоже должна влезать.
    const onWindows = instructionsFor(
      { ...connector, kind: 'computer', label: '', account: null, tools: [], description },
      live,
      null,
    ).replace(COMPUTER_GUIDE, computerGuide(true))

    expect(onWindows.length).toBeLessThanOrEqual(CLAUDE_INSTRUCTIONS_MAX)
  })

  // Проект с замком (ADR 0302): терминал он не держит, поэтому правило о файлах обязано дойти целиком и
  // не спорить с советом выбирать файл в системном окне.
  it('правило о проверенных файлах доходит целиком и отменяет выбор файла в системном окне', () => {
    const description = 'x'.repeat(CONNECTOR_DESCRIPTION_MAX)

    for (const kind of ['browser', 'computer', 'workstation'] as const) {
      const stored = { ...connector, kind, label: '', account: null, tools: [], description }
      const text = instructionsFor(stored, live, null, '/p', ['computer'], null, true)
      const note = GUARD_NOTES[kind] ?? 'missing'

      expect(text).toContain(note)
      expect(text.indexOf(note) + note.length).toBeLessThanOrEqual(CLAUDE_INSTRUCTIONS_MAX)
      expect(text).not.toMatch(/pick the file in the dialog with the computer tools/)
      expect(instructionsFor(stored, live, null, '/p', ['computer'])).not.toContain(note)
    }
  })

  // Правило отправки (ADR 0240, 0247) стоит в правилах вида - раньше слов человека, заметок о
  // соседях и инструкций проекта: при любой их длине Claude Code его не обрежет.
  it('правило отправки Browser и Computer Use целиком в пределе Claude Code при любых словах человека', () => {
    const description = 'x'.repeat(CONNECTOR_DESCRIPTION_MAX)
    const aliases = Array.from({ length: CONNECTOR_ALIASES_MAX }, (_, index) =>
      `${index}`.padEnd(CONNECTOR_ALIAS_MAX, 'y'),
    )
    const inProjects = {
      '/p': { browserProfile: 'Work', instructions: 'z'.repeat(CONNECTOR_INSTRUCTIONS_MAX) },
    }

    for (const kind of ['browser', 'computer'] as const) {
      const text = instructionsFor(
        {
          ...connector,
          kind,
          label: '',
          account: null,
          tools: [],
          description,
          aliases,
          inProjects,
        },
        live,
        null,
        '/p',
        ['computer', 'browser'],
      )
      const at = text.indexOf(SEND_RULE)

      expect(at).toBeGreaterThan(-1)
      expect(at + SEND_RULE.length).toBeLessThanOrEqual(CLAUDE_INSTRUCTIONS_MAX)
    }
  })

  // Пояснение самой IDE растёт с каждой её областью (трекер - строкой): описание человека всё равно
  // должно доходить целиком.
  it('пояснение самой IDE с описанием и алиасами предельной длины укладывается в предел Claude Code', () => {
    const description = 'x'.repeat(CONNECTOR_DESCRIPTION_MAX)
    // ADR 0152: свои алиасы - тоже слова человека, их предел входит в тот же бюджет.
    const aliases = Array.from({ length: CONNECTOR_ALIASES_MAX }, (_, index) =>
      `${index}`.padEnd(CONNECTOR_ALIAS_MAX, 'y'),
    )
    const text = instructionsFor(
      {
        ...connector,
        kind: 'workstation',
        label: '',
        account: null,
        tools: [],
        description,
        aliases,
      },
      live,
      null,
    )

    expect(text.length).toBeLessThanOrEqual(CLAUDE_INSTRUCTIONS_MAX)
    expect(text).toContain('tracker_add_cards')
    // Раскладка трекера (ADR 0111, 0296) - в пояснении: описания инструментов модель видит не сразу.
    expect(text).toContain('One task - one card; its steps are subtasks in it')
    expect(text).toContain('Mark each done as soon as it is done and checked (tracker_subtasks)')
    expect(text).toContain('suggest a new one and wait for a yes')
    // Вид карточки (ADR 0298): отказ инструмента - страховка, а писать верно модель должна сразу.
    expect(text).toContain('first a few plain sentences on what and why')
    expect(text).toContain('News is a comment, one thought each')
    // Ссылка на карточку (ADR 0113) и её номер (ADR 0229) - человек кладёт их в чат первым словом.
    expect(text).toContain('aw://tracker/card/<id> and a number like #412 are tracker cards')
    // Сделал работу карточки - закрой её сам (ADR 0265): голая ссылка и номер этих слов не несут.
    expect(text).toContain('Did the work of a card the user gave you - close it yourself')
    // Ссылка на встречу (ADR 0258) - так же.
    expect(text).toContain('aw://calendar/meeting/<id> is a meeting of their calendar')
    // Сценарии - только инструментами IDE (ADR 0146): генератор их файлов затёр бы правки из панели.
    expect(text).toContain('create and change them only with save_scenario')
    expect(text).toContain('Never edit their files on disk or generate them with scripts.')
    expect(text).toContain(description)
    expect(text).toContain(aliases.at(-1))
  })

  it('пояснение Walkthrough с описанием предельной длины укладывается в предел Claude Code', () => {
    const description = 'x'.repeat(CONNECTOR_DESCRIPTION_MAX)
    const text = instructionsFor(
      { ...connector, kind: 'walkthrough', label: 'Voice', account: null, tools: [], description },
      live,
      null,
    )

    expect(text.length).toBeLessThanOrEqual(CLAUDE_INSTRUCTIONS_MAX)
    // Решения владельца (ADR 0134, 0135, 0140): везде Computer Use, Browser - только прочитать; каждая
    // подсветка - со своим пояснением, вопрос - только ask, взятая человеком мышь - не конец.
    expect(text).toContain('Look and act with Computer Use everywhere, Chrome too')
    expect(text).toContain('Show each thing with highlight and explain it in its say')
    expect(text).toContain('Ask only with ask, never end your turn on a question')
    expect(text).toContain('The user may take the mouse or draw with the marker for a moment')
    // ADR 0140: показ - внутри звонка по просьбе человека, finish его кончает. ADR 0151: трубку
    // после показа кладёт IDE по тишине человека, модель - никогда.
    expect(text).toContain('In a voice call, when the user asks to show or walk them through')
    expect(text).toContain("the IDE hangs up after 5 seconds of the user's silence")
    expect(text).toContain('Never hang up yourself.')
    expect(text).toContain(description)
  })

  it('описание человека - отдельной строкой, пустое не добавляет ничего', () => {
    const described = { ...connector, description: '  Client mail: invoices only  ' }

    expect(instructionsFor(described, live, null)).toMatch(
      /\nThe user describes this connector: Client mail: invoices only$/,
    )
    expect(instructionsFor(connector, live, null)).not.toContain('describes')
  })
})
