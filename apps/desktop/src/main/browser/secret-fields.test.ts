import { it, expect, describe } from 'vitest'

import { BrowserAgent } from './browser-agent'
import { secretHider, whileTyping } from './secret-fields'
import { FakeHub } from './__fixtures__/fake-hub'

/** Вкладка, где в помеченных полях лежат эти значения; ссылок на поля у чата нет. */
const setup = async (...values: string[]) => {
  const hub = new FakeHub()

  hub.connect('work', 'Work')
  hub.cdp.set('Runtime.evaluate', () => ({ result: { value: values } }))

  const agent = new BrowserAgent(hub)
  const call = { conversationId: 'chat', projectPath: '/work/app' } as never

  await agent.open(call, 'https://r12.glkvm.com/')

  return agent.page(call)
}

describe('снимок и секрет в поле', () => {
  it('прячет значение поля, остальной текст - как есть', async () => {
    const hide = await secretHider(await setup('hunter2  secret'), false)

    // Снимок сжимает пробелы - значение сравнивается так же.
    expect(hide?.('hunter2 secret')).toBe('•••')
    expect(hide?.('hun')).toBe('hun')
    expect(hide?.('')).toBe('')
    expect(hide?.('Paste')).toBe('Paste')
  })

  it('дерево прочитано посреди набора - прячет и начало значения', async () => {
    const page = await setup('hunter2')

    // Набор кончился, пока снимок читал метки: в дереве ещё начало.
    expect((await secretHider(page, true))?.('hun')).toBe('•••')

    // Набор начался, пока снимок читал дерево.
    const hide = await whileTyping(page, 'e1', () => secretHider(page, false)).catch(() => null)

    expect(hide?.('hun')).toBe('•••')
  })

  it('секретов нет - прятать нечего', async () => {
    expect(await secretHider(await setup(), true)).toBeNull()
  })
})
