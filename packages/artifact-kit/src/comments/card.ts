import { icon, isLower } from '../draw/html.ts'
import { el, say, nameIt, capNode, setFold, foldNode, iconButton } from '../runtime/dom.ts'
import { enter } from '../runtime/motion.ts'
import { composerOf } from './composer.ts'
import type { Composer } from './composer.ts'
import { faceOf, whenOf } from './face.ts'
import { NEW } from './state.ts'
import type { Layer } from './state.ts'
import { sideOf, isQuote, spotName } from './thread.ts'
import type { Place, Thread, Message } from './thread.ts'

/**
 * Карточки панели. Узел живёт, пока жива ветка: не пересоздаётся, поэтому всё меняется плавно и
 * набранное не теряется.
 */
export interface Card<Data> {
  node: HTMLElement
  composer: Composer
  update(data: Data): void
}

const messageOf = (layer: Layer, threadId: string, first: Message) => {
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
  const head = el(
    'div',
    { className: 'cm-who' },
    el('b', { dir: 'auto' }, capNode(first.by)),
    mark && el('em', {}, mark),
    el('span', { className: 'cm-grow' }),
    el('span', { className: 'cm-aside' }, time, remove),
  )
  const node = el('div', { className: 'cm-message' }, faceOf(first), el('div', {}, head, body))

  return {
    node,
    update(message: Message) {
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

/** Подвижная ссылка на место: значок, цитата или имя блока. */
const stripOf = (layer: Layer, at: Place, onclick: () => void) => {
  const text = el('span', { className: 'cm-where', dir: 'auto' })
  const sign = el('span', {
    className: 'cm-sign',
    innerHTML: icon(isQuote(at) ? 'text-quote' : 'square-dashed-mouse-pointer', 16),
  })
  const node = el('button', { type: 'button', className: 'cm-strip', onclick }, sign, text)
  const name = spotName(at)
  const shown = name.length > 90 ? `${name.slice(0, 90)}...` : name

  return {
    node,
    update() {
      const isLost = !layer.anchors.find(at)
      const words = isLost ? `${shown}: ${layer.w.gone}` : shown
      node.classList.toggle('is-lost', isLost)
      say(text, words)
      if (isLower(words)) text.dataset.case = 'lower'
      else delete text.dataset.case
      node.setAttribute('aria-label', `${isQuote(at) ? layer.w.comment : layer.w.block}: ${shown}`)
    },
  }
}

export const cardOf = (layer: Layer, first: Thread): Card<Thread> => {
  const { id } = first
  const open = () => {
    layer.focus(id)
    layer.scrollTo(first.at)
  }
  const toggle = () => {
    if (layer.active === id) {
      layer.release()
      layer.draw()
    } else open()
  }
  const strip = stripOf(layer, first.at, toggle)
  const isMine = layer.isOwner || first.messages[0]?.uid === layer.host.me.uid
  const settle = iconButton(
    'check',
    'cm-round cm-settle',
    () => {
      const isResolved = !layer.threads.find((one) => one.id === id)?.resolved
      if (layer.active === id) layer.active = null
      layer.change(
        (list) => list.map((one) => (one.id === id ? { ...one, resolved: isResolved } : one)),
        () => layer.host.resolve(id, isResolved),
      )
    },
    17,
  )
  const ask = (value: string | null) => {
    layer.asking = value
    layer.draw()
  }
  const drop = iconButton('trash', 'cm-round', () => ask(layer.asking === id ? null : id), 16)
  const mine = el('span', { className: 'cm-mine', innerHTML: icon('lock', 14) })
  const sure = el('p')
  const noName = capNode()
  const yesName = capNode()
  const removeAll = () => {
    layer.asking = null
    if (layer.active === id) layer.active = null
    layer.change(
      (list) => list.filter((one) => one.id !== id),
      () => layer.host.removeThread(id),
    )
  }
  const no = el(
    'button',
    { type: 'button', className: 'cm-quiet', onclick: () => ask(null) },
    noName,
  )
  const yes = el('button', { type: 'button', className: 'cm-danger', onclick: removeAll }, yesName)
  const sureFold = foldNode(el('div', { className: 'cm-sure' }, sure, no, yes))
  const list = el('div', { className: 'cm-messages' })
  const composer = composerOf(layer, id, {
    onSend: (text) => {
      layer.send(id, text)
      composer.focus()
    },
  })
  const composerFold = foldNode(composer.node)
  const replyName = capNode()
  const chatName = capNode()
  const reply = el(
    'button',
    {
      type: 'button',
      className: 'cm-reply',
      innerHTML: icon('reply', 16),
      onclick: () => layer.focus(id, true),
    },
    replyName,
  )
  const toChat =
    layer.host.toChat &&
    el(
      'button',
      {
        type: 'button',
        className: 'cm-reply cm-tochat',
        innerHTML: icon('send-horizontal', 16),
        onclick: () => layer.host.toChat?.([id]),
      },
      chatName,
    )
  const replyFold = foldNode(el('div', { className: 'cm-actions' }, reply, toChat))
  const top = el(
    'div',
    { className: 'cm-top' },
    strip.node,
    first.mine && mine,
    layer.isOwner && drop,
    isMine && settle,
  )
  const node = el(
    'article',
    { className: 'cm-thread' },
    top,
    sureFold,
    list,
    replyFold,
    composerFold,
  )
  // Карточка целиком - вход в ветку; повторное нажатие по ней выделение снимает.
  node.onclick = (event) => {
    const target = event.target as Element
    if (target.closest('button, input, textarea') || getSelection()?.toString()) return
    toggle()
  }
  const views = new Map<string, ReturnType<typeof messageOf>>()
  // Появление играет только новое слово в открытой карточке: у первых сотен сообщений страницы оно
  // пересчитывало бы раскладку на каждом и подвешивало бы её целиком.
  let isDrawn = false

  return {
    node,
    composer,
    update(thread) {
      const isActive = layer.active === id
      const words = layer.w
      node.classList.toggle('is-active', isActive)
      node.classList.toggle('is-resolved', Boolean(thread.resolved))
      strip.update()
      nameIt(settle, thread.resolved ? words.reopen : words.resolve)
      settle.innerHTML = icon(thread.resolved ? 'rotate-ccw' : 'check', thread.resolved ? 16 : 17)
      nameIt(drop, words.removeThread)
      nameIt(mine, words.mine)
      say(sure, words.sure.replace('{n}', String(thread.messages.length)))
      say(noName, words.cancel)
      say(yesName, words.remove)
      setFold(sureFold, layer.asking === id)
      for (const message of thread.messages) {
        let view = views.get(message.id)
        if (!view) {
          view = messageOf(layer, id, message)
          views.set(message.id, view)
          list.append(view.node)
          if (isDrawn && layer.open) enter(view.node)
        }
        view.update(message)
      }
      isDrawn = true
      const alive = new Set(thread.messages.map((one) => one.id))
      for (const [messageId, view] of views) {
        if (alive.has(messageId)) continue
        view.node.remove()
        views.delete(messageId)
      }
      say(replyName, words.reply)
      say(chatName, words.chat)
      composer.update(words.reply, words.reply)
      const isQuiet = !thread.resolved && layer.asking !== id
      setFold(replyFold, !isActive && isQuiet)
      setFold(composerFold, isActive && isQuiet)
    },
  }
}

export const draftOf = (layer: Layer, at: Place): Card<void> & { at: Place } => {
  const strip = stripOf(layer, at, () => {
    if (layer.active !== NEW) return layer.focus(NEW, true)
    layer.release()
    layer.draw()
  })
  const tag = capNode()
  const composer = composerOf(layer, NEW, {
    onCancel: () => layer.dropDraft(),
    onSend: (text) => layer.send(NEW, text),
  })
  const composerFold = foldNode(composer.node)
  const goName = capNode()
  const dropName = capNode()
  const go = el(
    'button',
    {
      type: 'button',
      className: 'cm-reply',
      innerHTML: icon('pencil', 15),
      onclick: () => layer.focus(NEW, true),
    },
    goName,
  )
  const drop = el(
    'button',
    {
      type: 'button',
      className: 'cm-reply',
      innerHTML: icon('trash', 15),
      onclick: () => layer.dropDraft(),
    },
    dropName,
  )
  const rest = foldNode(el('div', { className: 'cm-actions' }, go, drop))
  const top = el(
    'div',
    { className: 'cm-top' },
    strip.node,
    el('span', { className: 'cm-tag' }, tag),
  )
  const node = el('article', { className: 'cm-thread is-draft' }, top, composerFold, rest)

  return {
    node,
    at,
    composer,
    update() {
      const isActive = layer.active === NEW
      node.classList.toggle('is-active', isActive)
      strip.update()
      say(tag, layer.w.draft)
      composer.update(layer.w.write, layer.w.send)
      say(goName, layer.w.resume)
      say(dropName, layer.w.cancel)
      setFold(composerFold, isActive)
      setFold(rest, !isActive)
    },
  }
}
