// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { Conversation, AgentPanelState } from '@shared/conversation'

import { useComposerStore } from './composer.store'
import type { ComposerDraft } from './draft.types'
import { EMPTY_DRAFT } from './draft.utils'
import { useDropSpareTabs } from './spare-tabs.hooks'

const { dropSpare } = vi.hoisted(() => ({ dropSpare: vi.fn(() => Promise.resolve(null)) }))

vi.mock('./conversation-actions.hooks', () => ({ useConversationActions: () => ({ dropSpare }) }))

const tab = (id: string, spare = false) =>
  ({ id, projectPath: '/shotter', ...(spare && { spare: true }) }) as Conversation

const stateOf = (...conversations: Conversation[]) => ({ conversations }) as AgentPanelState

const draftOf = (value: string): ComposerDraft => ({
  tokens: [{ kind: 'text', value }],
  quotes: [],
})

const Panel = ({ state }: { state: AgentPanelState }) => {
  useDropSpareTabs(state)

  return null
}

const root = () => createRoot(document.createElement('div'))
let panel = root()

const show = (state: AgentPanelState) => act(() => panel.render(createElement(Panel, { state })))

const write = (id: string, draft: ComposerDraft) =>
  act(() => useComposerStore.getState().setDraft(id, draft))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useComposerStore.setState({ drafts: {} })
  dropSpare.mockClear()
  panel = root()
})

afterEach(() => act(() => panel.unmount()))

describe('запасная вкладка в окне', () => {
  it('в ней ничего не писали, а рядом встал разговор - уходит, просьба одна', () => {
    show(stateOf(tab('spare', true)))
    expect(dropSpare).not.toHaveBeenCalled()

    show(stateOf(tab('spare', true), tab('chat')))
    show(stateOf(tab('spare', true), tab('chat')))
    expect(dropSpare.mock.calls).toEqual([['spare']])
  })

  it('вернулась с диска с черновиком, Send очистил поле - вкладка остаётся: сообщение ещё в пути', () => {
    useComposerStore.setState({ drafts: { spare: draftOf('Remove these two buttons') } })
    show(stateOf(tab('spare', true), tab('chat')))
    write('spare', EMPTY_DRAFT)

    expect(dropSpare).not.toHaveBeenCalled()
  })

  it('человек стёр текст, чтобы написать иначе, - вкладка не уходит из-под рук', () => {
    show(stateOf(tab('spare', true)))
    write('spare', draftOf('Remove'))
    write('spare', EMPTY_DRAFT)
    show(stateOf(tab('spare', true), tab('chat')))

    expect(dropSpare).not.toHaveBeenCalled()
  })
})
