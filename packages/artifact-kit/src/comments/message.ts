import { el, say, nameIt, capNode, iconButton } from '../runtime/dom.ts'
import { faceOf, whenOf } from './face.ts'
import type { Layer } from './state.ts'
import { sideOf } from './thread.ts'
import type { Thread, Message } from './thread.ts'

/** Одно сообщение ветки: кто, когда, что; своё можно убрать, новый ответ гостю помечен. */
export const messageOf = (layer: Layer, threadId: string, first: Message) => {
  const time = capNode('', 'cm-time')
  const side = sideOf(first)
  const mark = side === 'guest' ? null : capNode()
  const drop = () => {
    const thread = layer.threads.find((one) => one.id === threadId)
    if (!thread) return
    // Последнее живое сообщение уносит с собой и ветку.
    if (thread.messages.filter((one) => !one.gone).length === 1) {
      layer.change(
        (list) => list.filter((one) => one.id !== threadId),
        () => layer.host.removeThread(threadId),
      )

      return
    }
    const clear = (one: Message) => (one.id === first.id ? { ...one, text: '', gone: true } : one)
    layer.change(
      (list) =>
        list.map((one) =>
          one.id === threadId ? { ...one, messages: one.messages.map(clear) } : one,
        ),
      () => layer.host.removeMessage(threadId, first.id),
    )
  }
  const isMine = layer.isOwner || first.uid === layer.host.me.uid
  const remove = isMine ? iconButton('trash', 'cm-remove', drop, 15) : null
  const body = el('p', { className: 'cm-text', dir: 'auto', textContent: first.text })
  const newName = capNode()
  const newMark = el('em', { className: 'cm-new' }, newName)
  const head = el(
    'div',
    { className: 'cm-who' },
    el('b', { dir: 'auto' }, capNode(first.by)),
    mark && el('em', {}, mark),
    newMark,
    el('span', { className: 'cm-grow' }),
    el('span', { className: 'cm-aside' }, time, remove),
  )
  const node = el('div', { className: 'cm-message' }, faceOf(first), el('div', {}, head, body))

  return {
    node,
    update(message: Message, thread: Thread) {
      layer.fresh.watch(head, thread, message)
      const isNew = layer.fresh.isNew(thread, message)
      node.classList.toggle('is-new', isNew)
      newMark.hidden = !isNew
      say(newName, layer.w.fresh)
      say(time, whenOf(message.time, layer.lang))
      if (mark) say(mark, side === 'ai' ? layer.w.ai : layer.w.author)
      if (remove) nameIt(remove, layer.w.remove)
      if (!message.gone) return
      node.classList.add('is-gone')
      remove?.remove()
      say(body, layer.w.removed)
    },
  }
}
