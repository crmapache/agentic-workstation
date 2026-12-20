import { runInThisContext } from 'node:vm'

import { Window } from 'happy-dom'
import type { HTMLElement } from 'happy-dom'
import { it, expect, describe } from 'vitest'

import { SEND_STATE } from './send-scripts'

type State = { text: string; composer: string; conversation: string }

/** Функция страницы - функцией теста: та же строка, что уходит в Chrome. */
const sendState = runInThisContext(`(${SEND_STATE})`) as (this: unknown, button: unknown) => State

const { document } = new Window({ height: 800 })

/** Разметки у happy-dom нет: верх и высота блока - из data-box, без него коробки нет (0). */
const page = (html: string) => {
  document.body.innerHTML = html

  for (const node of document.querySelectorAll('*') as unknown as Iterable<HTMLElement>) {
    const [top = 0, height = 0] = (node.getAttribute('data-box') ?? '').split('+').map(Number)

    node.getBoundingClientRect = () =>
      ({ top, height, bottom: top + height }) as ReturnType<HTMLElement['getBoundingClientRect']>
  }

  return {
    field: document.querySelector('textarea'),
    send: document.querySelector('button'),
  }
}

/** Teams 19 декабря 2026: лента и подвал с полем - дети обёртки display: contents. */
const teams = (attached = '') => `
  <div data-box="150+650">
    <div style="display: contents">
      <div data-box="150+490"><p data-box="200+20">BANRESERV-269.zip</p></div>
      <div data-box="640+160">
        ${attached}
        <div data-box="670+80"><textarea data-box="670+80">Hola</textarea></div>
        <button data-box="760+30">Send</button>
      </div>
    </div>
  </div>`

describe('область поля и переписка', () => {
  it('файл из ленты - переписка, а не вложение: с кнопкой и без неё', () => {
    const { field, send } = page(teams())

    for (const button of [send, null]) {
      const state = sendState.call(field, button)

      expect(state.text).toBe('Hola')
      expect(state.composer).not.toContain('BANRESERV-269.zip')
      expect(state.conversation).toContain('BANRESERV-269.zip')
    }
  })

  // Teams перерисовывает «Send» после набора: ссылка из снимка ведёт на узел, которого уже нет.
  it('кнопки из снимка на странице уже нет - область поля без ленты', () => {
    const { field, send } = page(teams())

    send?.remove()

    expect(sendState.call(field, send).composer).not.toContain('BANRESERV-269.zip')
  })

  it('файл у самого поля виден как вложение', () => {
    const { field } = page(teams('<div data-box="645+20">plan.pdf</div>'))

    expect(sendState.call(field, null).composer).toContain('plan.pdf')
  })
})
