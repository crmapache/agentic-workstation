import type { MouseEvent } from 'react'
import { it, vi, expect, describe } from 'vitest'

import { isMissing, openedProvider, chatTriggerProps } from './chat-targets.utils'

const providers = [
  { id: 'claude' as const, available: true },
  { id: 'codex' as const, available: false },
]

const click = (detail: number) => ({ detail }) as MouseEvent

describe('чья панель открыта сбоку (ADR 0271)', () => {
  it('открыта - её провайдер, и пока список провайдеров не пришёл', () => {
    expect(openedProvider('claude-code', providers)).toBe('claude')
    expect(openedProvider('open-models', [])).toBe('opencode')
  })

  it('закрыта - никто: выбирает человек', () => {
    expect(openedProvider(null, providers)).toBeNull()
  })

  it('открыта панель того, кого нет на машине, - выбирает человек', () => {
    expect(isMissing(providers, 'codex')).toBe(true)
    expect(openedProvider('codex', providers)).toBeNull()
  })
})

describe('нажатие кнопки «в чат»', () => {
  const menu = { popoverTarget: 'menu', 'aria-expanded': false }

  it('панель закрыта - кнопка открывает меню', () => {
    expect(chatTriggerProps(null, menu, vi.fn())).toBe(menu)
  })

  it('панель открыта - сразу к её провайдеру, меню к кнопке не привязано', () => {
    const start = vi.fn()
    const props = chatTriggerProps('claude', menu, start)

    expect(props).not.toHaveProperty('popoverTarget')
    if ('onClick' in props) props.onClick(click(1))
    expect(start).toHaveBeenCalledExactlyOnceWith('claude')
  })

  it('с клавиатуры (detail 0) - тоже, а двойной щелчок второго чата не заводит', () => {
    const start = vi.fn()
    const props = chatTriggerProps('claude', menu, start)

    if ('onClick' in props) {
      props.onClick(click(0))
      props.onClick(click(2))
    }
    expect(start).toHaveBeenCalledTimes(1)
  })
})
