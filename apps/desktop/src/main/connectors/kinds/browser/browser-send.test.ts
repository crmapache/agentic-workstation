import { it, expect, describe, afterEach } from 'vitest'

import type { GoalOutbound } from '@shared/goals'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

import { SEND_STATE } from '../../../browser/send-scripts'
import { FakeHub } from '../../../browser/__fixtures__/fake-hub'
import { createBrowserSource } from './browser-tools'

// Отправка людям из Chrome (ADR 0240): только send, со сверкой текста, вложений и переписки
// прямо перед нажатием; обычные Enter, submit и клик по «Send» у черновика - отказ.

const text = (result: CallToolResult): string =>
  result.content.map((item) => (item.type === 'text' ? item.text : `[${item.type}]`)).join('\n')

const CHAT = 'Ana\nHola, ¿mañana a las 10?\n10:41'

describe('send в Browser', () => {
  const sources: ReturnType<typeof createBrowserSource>[] = []

  afterEach(async () => {
    await Promise.all(sources.splice(0).map((source) => source.dispose()))
  })

  /**
   * Вкладка чата: поле сообщения e1 в фокусе, кнопка «Send». Что страница отвечает - по живому
   * состоянию: текст поля, переписка, ушло ли сообщение (Enter в поле).
   */
  const chat = async (outbound: GoalOutbound | null = null) => {
    const hub = new FakeHub()
    const page = { field: '', conversation: CHAT, sent: false }

    hub.connect('work', 'Work')
    hub.cdp.set('Accessibility.getFullAXTree', () => ({
      nodes: [
        { nodeId: '1', role: { value: 'RootWebArea' }, childIds: ['2', '3'] },
        {
          nodeId: '2',
          parentId: '1',
          role: { value: 'textbox' },
          name: { value: 'Message' },
          backendDOMNodeId: 5,
        },
        {
          nodeId: '3',
          parentId: '1',
          role: { value: 'button' },
          name: { value: 'Send' },
          backendDOMNodeId: 6,
        },
      ],
    }))
    hub.cdp.set('Runtime.evaluate', (params) =>
      String(params['expression']).includes('activeElement')
        ? { result: { value: { kind: 'editable', text: page.field, length: page.field.length } } }
        : { result: { value: page.conversation } },
    )
    hub.cdp.set('DOM.resolveNode', () => ({ object: { objectId: 'node-1' } }))
    hub.cdp.set('Runtime.callFunctionOn', (params) =>
      params['functionDeclaration'] === SEND_STATE
        ? {
            result: {
              value: {
                kind: 'editable',
                text: page.sent ? '' : page.field,
                focused: true,
                composer: '',
                unnamed: 0,
                conversation: page.conversation,
              },
            },
          }
        : { result: { value: { gone: false, value: null } } },
    )
    hub.cdp.set('Input.insertText', (params) => {
      page.field += String(params['text'])

      return {}
    })
    hub.cdp.set('Input.dispatchKeyEvent', (params) => {
      if (params['type'] === 'keyDown' && typeof params['text'] === 'string')
        page.field += params['text']
      if (params['type'] === 'keyDown' && params['key'] === 'Enter') page.sent = true

      return {}
    })

    const source = createBrowserSource(hub)
    const launch = {
      id: 'p1',
      projectPath: '/p',
      workDir: '/p',
      conversationId: 'tab-1',
      outbound,
    }

    sources.push(source)

    const call = (name: string, args: Record<string, unknown> = {}) =>
      source.callTool(name, args, undefined, launch)

    await call('open', { url: 'https://chat.example/ana' })

    const snap = text(await call('snapshot'))
    const field = /textbox "Message" \[ref=(e\d+)\]/.exec(snap)?.[1] ?? ''

    return { hub, page, call, field }
  }

  const enterSent = (hub: FakeHub) =>
    hub.requests.some((request) => {
      const params = request.params['params'] as Record<string, unknown> | undefined

      return params?.['type'] === 'keyDown' && params['key'] === 'Enter'
    })

  it('send - ступень отправки, как загрузка', async () => {
    const { hub } = await chat()
    const source = createBrowserSource(hub)

    sources.push(source)

    const tools = await source.listTools()

    expect(tools.find((tool) => tool.name === 'send')?.access).toBe('outbound')
    expect(tools.find((tool) => tool.name === 'upload')?.access).toBe('outbound')
  })

  it('без слов человека - отказ; набрано не здесь - посмотреть самой и отправить', async () => {
    const { hub, page, call, field } = await chat()

    page.field = 'Hi'

    const noApproval = await call('send', { field, text: 'Hi', key: 'Enter' })

    expect(noApproval.isError).toBe(true)
    expect(text(noApproval)).toMatch(/approval/)

    const noDraft = await call('send', { field, text: 'Hi', key: 'Enter', approval: 'отправь' })

    expect(noDraft.isError).toBe(true)
    expect(text(noDraft)).toMatch(/nothing to compare the conversation with/)
    expect(enterSent(hub)).toBe(false)

    const sent = await call('send', { field, text: 'Hi', key: 'Enter', approval: 'отправь' })

    expect(text(sent)).toMatch(/"sent": true/)
  })

  // ADR 0247: отправку держит код только у поручения без человека - drafts и confirm.
  it('у поручения: Enter в поле с набранным и type с submit в поле сообщения - отказ, ничего не нажато', async () => {
    const { hub, page, call } = await chat('drafts')

    page.field = 'Mañana a las 11'

    const enter = await call('press', { keys: 'Enter' })

    expect(enter.isError).toBe(true)
    expect(text(enter)).toMatch(/Use the send tool/)

    const submit = await call('type', { text: 'ok', submit: true })

    expect(submit.isError).toBe(true)
    expect(text(submit)).toMatch(/one blind step/)
    expect(enterSent(hub)).toBe(false)
  })

  // ADR 0247: в чате правило держит пояснение - подсказку модели ИИ модель отправляет сама.
  it('в обычном разговоре Enter в поле с набранным нажимается', async () => {
    const { hub, page, call } = await chat()

    page.field = 'Continue'

    const enter = await call('press', { keys: 'Enter' })

    expect(enter.isError).toBeFalsy()
    expect(enterSent(hub)).toBe(true)
  })

  it('текст поля не тот - не отправляет и показывает расхождение', async () => {
    const { hub, call, field } = await chat()

    await call('type', { text: 'Mañana a las 12' })

    const refused = await call('send', {
      field,
      text: 'Mañana a las 11',
      key: 'Enter',
      approval: 'да, отправляй',
    })

    expect(refused.isError).toBe(true)
    expect(text(refused)).toMatch(/line 1, character 15/)
    expect(enterSent(hub)).toBe(false)
  })

  it('пришло новое сообщение - стоп с его текстом; после нового одобрения - уходит', async () => {
    const { hub, page, call, field } = await chat()

    await call('type', { text: 'Mañana a las 11' })
    page.conversation = `${CHAT}\nAna\nMejor el jueves\n10:44`

    const args = { field, text: 'Mañana a las 11', key: 'Enter', approval: 'отправь' }
    const refused = await call('send', args)

    expect(refused.isError).toBe(true)
    expect(text(refused)).toMatch(/> Mejor el jueves/)
    expect(enterSent(hub)).toBe(false)

    const sent = await call('send', args)

    expect(sent.isError).toBeFalsy()
    expect(text(sent)).toMatch(/"sent": true/)
    expect(enterSent(hub)).toBe(true)

    // Поле пусто: второй раз то же сообщение без набора не уйдёт.
    expect((await call('send', args)).isError).toBe(true)
  })

  // ADR 0255: черновик был один на вкладку, и второй чат упирался в черновик первого.
  it('вкладка перешла в другой чат - у его сообщения свой черновик', async () => {
    const { page, call, field } = await chat()

    await call('type', { text: 'Hola' })
    await call('navigate', { url: 'https://chat.example/bea' })

    page.field = ''
    page.conversation = 'Bea\n¿Vienes?'

    await call('snapshot')
    await call('type', { text: 'Mañana a las 11' })

    const args = { field, text: 'Mañana a las 11', key: 'Enter', approval: 'отправь' }

    expect(text(await call('send', args))).toMatch(/"sent": true/)
  })
})
