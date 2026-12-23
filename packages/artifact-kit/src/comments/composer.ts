import { icon } from '../draw/html.ts'
import { el, say, nameIt, capNode, setFold, foldNode } from '../runtime/dom.ts'
import { face } from './face.ts'
import type { Layer } from './state.ts'
import { NAME_MAX, TEXT_MAX } from './thread.ts'

/** Поле ответа: одно на карточку, живёт вместе с ней. Гость сначала называет себя. */
export interface Composer {
  node: HTMLElement
  focus(): void
  update(hint: string, action: string): void
}

const SHAKE = ['0', '-5px', '4px', '-2px', '0'].map((translate) => ({ translate }))

export const composerOf = (
  layer: Layer,
  id: string,
  { onSend, onCancel }: { onSend: (text: string) => void; onCancel?: () => void },
): Composer => {
  const who = el('input', {
    className: 'cm-name',
    autocomplete: 'name',
    maxLength: NAME_MAX,
    dir: 'auto',
  })
  const nameFold = foldNode(who)
  const error = el('p', { className: 'cm-error' })
  error.setAttribute('role', 'alert')
  const errorFold = foldNode(error)
  const text = el('textarea', {
    rows: 1,
    dir: 'auto',
    value: layer.texts[id] ?? '',
    maxLength: TEXT_MAX,
  })
  const meName = capNode()
  const me = el('button', {
    type: 'button',
    className: 'cm-me',
    onclick: () => {
      layer.renaming = true
      layer.draw()
      who.value = layer.name
      who.focus()
      who.select()
    },
  })
  const cancelName = capNode()
  const cancel = el(
    'button',
    { type: 'button', className: 'cm-quiet', onclick: () => onCancel?.() },
    cancelName,
  )
  const send = el('button', {
    type: 'submit',
    className: 'cm-send',
    innerHTML: icon('arrow-up', 18),
  })
  const row = el(
    'div',
    { className: 'cm-row' },
    me,
    el('span', { className: 'cm-grow' }),
    onCancel && cancel,
    send,
  )
  const box = el('div', { className: 'cm-box' }, nameFold, text, row)
  const node = el('form', { className: 'cm-composer', noValidate: true }, box, errorFold)

  const isAnonymous = () => !layer.isOwner && (!layer.name || layer.renaming)
  const ready = () => send.classList.toggle('is-ready', Boolean(text.value.trim()))
  text.oninput = () => {
    layer.texts[id] = text.value
    layer.keep()
    ready()
  }
  text.onkeydown = (event) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) node.requestSubmit()
  }
  who.oninput = () => setFold(errorFold, false)
  node.onsubmit = (event) => {
    event.preventDefault()
    if (isAnonymous()) {
      const name = who.value.trim()
      if (!name) {
        error.textContent = layer.w.needName
        setFold(errorFold, true)
        box.animate(SHAKE, { duration: 260 })
        who.focus()

        return
      }
      layer.name = name
      layer.renaming = false
      layer.host.rename?.(name)
    }
    const words = text.value.trim()
    if (!words) return text.focus()
    layer.failed.delete(id)
    text.value = ''
    layer.texts[id] = ''
    ready()
    onSend(words)
  }

  return {
    node,
    focus: () => (isAnonymous() ? who : text).focus({ preventScroll: true }),
    update(hint, action) {
      const { w, name } = layer
      who.placeholder = w.name
      who.setAttribute('aria-label', w.name)
      text.placeholder = hint
      text.setAttribute('aria-label', hint)
      // Слова не ушли: они снова в поле, рядом - почему.
      const kept = layer.texts[id] ?? ''
      if (layer.failed.has(id)) {
        if (!text.value) text.value = kept
        error.textContent = w.failed
        setFold(errorFold, true)
      }
      nameIt(send, action)
      say(cancelName, w.cancel)
      ready()
      setFold(nameFold, isAnonymous())
      me.classList.toggle('is-on', !isAnonymous())
      me.disabled = layer.isOwner
      if (me.dataset.who !== name) {
        me.dataset.who = name
        me.replaceChildren(face(name || '?'), meName)
      }
      say(meName, name)
      me.title = layer.isOwner ? '' : w.change
    },
  }
}
