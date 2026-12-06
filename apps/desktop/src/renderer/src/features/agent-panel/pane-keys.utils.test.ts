// @vitest-environment happy-dom
import { it, expect, describe, afterEach } from 'vitest'

import { PERMISSION_MODES } from '@shared/conversation'
import { CODEX_CAPABILITIES } from '@shared/panel-capabilities'

import { nextMode, strayDigit, cardCovered } from './pane-keys.utils'

describe('Shift+Tab по режимам', () => {
  it('круг терминала, недоступные режимы пропускаются', () => {
    const all = { bypass: true, auto: true }

    expect(nextMode('default', all, PERMISSION_MODES)).toBe('acceptEdits')
    expect(nextMode('acceptEdits', all, PERMISSION_MODES)).toBe('plan')
    expect(nextMode('plan', all, PERMISSION_MODES)).toBe('bypassPermissions')
    expect(nextMode('bypassPermissions', all, PERMISSION_MODES)).toBe('auto')
    expect(nextMode('auto', all, PERMISSION_MODES)).toBe('default')
    expect(nextMode('plan', { bypass: false, auto: true }, PERMISSION_MODES)).toBe('auto')
    expect(nextMode('plan', { bypass: false, auto: false }, PERMISSION_MODES)).toBe('default')
  })

  it('режимы провайдера: у Codex нет «авто», зато есть «только чтение»', () => {
    const all = { bypass: true, auto: true }
    const { modes } = CODEX_CAPABILITIES

    expect(nextMode('acceptEdits', all, modes)).toBe('readOnly')
    expect(nextMode('readOnly', all, modes)).toBe('plan')
    expect(nextMode('plan', all, modes)).toBe('bypassPermissions')
    expect(nextMode('bypassPermissions', all, modes)).toBe('default')
    expect(nextMode('auto', all, modes)).toBe('default')
  })
})

/** Панель с полосой вкладок и разговором, рядом - дерево файлов. */
const mountPanel = (): HTMLElement => {
  document.body.innerHTML = `
    <div data-agent-panel>
      <div data-tab-strip><button id="tab">Chat</button><input id="rename" /></div>
      <div id="pane" tabindex="-1"><div id="feed">feed</div></div>
    </div>
    <div id="tree"><button id="row">a.ts</button></div>`

  return document.getElementById('pane') as HTMLElement
}

/** Чья цифра: нажатие на элементе, решение - как его увидит слушатель окна. */
const strayAt = (id: string | null, key: string, init: KeyboardEventInit = {}): boolean => {
  const pane = mountPanel()
  const target = id ? (document.getElementById(id) as HTMLElement) : document.body
  let verdict = false

  window.addEventListener('keydown', (event) => (verdict = strayDigit(event, pane)), { once: true })
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))

  return verdict
}

describe('цифры карточек мимо панели разговора', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('фокуса нет нигде или он на полосе вкладок - цифра карточки', () => {
    expect(strayAt(null, '1')).toBe(true)
    expect(strayAt('tab', '3')).toBe(true)
  })

  it('поле, сама панель, другие зоны, модификаторы и не цифры - не её', () => {
    expect(strayAt('rename', '1')).toBe(false)
    expect(strayAt('feed', '1')).toBe(false)
    expect(strayAt('row', '1')).toBe(false)
    expect(strayAt(null, '1', { metaKey: true })).toBe(false)
    expect(strayAt(null, '0')).toBe(false)
    expect(strayAt(null, 'a')).toBe(false)
  })

  it('боковое меню или модальное окно закрывают карточку', () => {
    expect(cardCovered(false)).toBe(false)
    expect(cardCovered(true)).toBe(true)

    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>'

    expect(cardCovered(false)).toBe(true)
  })
})
