import { el, all, scrollKind } from '../runtime/dom.ts'
import type { Lang } from '../schema/plain.ts'
import { interfaceWords } from '../words/interface.ts'
import { isRange, anchorsOf } from './anchors.ts'
import { freshOf } from './fresh.ts'
import type { Fresh } from './fresh.ts'
import { marksOf } from './marks.ts'
import { panelOf } from './panel.ts'
import { pointerOf } from './pointer.ts'
import { NEW } from './state.ts'
import type { Layer } from './state.ts'
import { OWNER } from './thread.ts'
import type { Place, Thread, Message, CommentsHost } from './thread.ts'

/** Слой комментариев поверх любой страницы. Разметку страницы не трогает. */
export interface Comments {
  setLang(lang: Lang): void
  /** Страница сдвинулась: метки и контур встают по новым местам. */
  redraw(): void
  open(threadId?: string): void
  /** Страницу открыли другим или закрыли: ссылки на ветки появляются и пропадают. */
  setAddress(address: string | null): void
}

interface Kept {
  open?: boolean
  shown?: boolean
  active?: string | null
  draft?: Place | null
  texts?: Record<string, string>
}

interface CommentsSetup {
  key: string
  lang: Lang
  isOpen?: boolean | undefined
  address: string | null
}

/** Начатое переживает и смену языка, и перезагрузку - но только в этой вкладке. */
const memory = (key: string) => ({
  read: (): Kept => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? '{}') as Kept
    } catch {
      return {}
    }
  },
  write: (value: Kept) => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* без памяти */
    }
  },
})

/**
 * Лист поверх страницы, на котором стоят метки, контур и кнопки. Погашенные остаются там, где их видели,
 * а страница потом бывает и короче (ADR 0287): лист срезает их своим краем, и прокрутка от них не растёт.
 */
const groundOver = (doc: HTMLElement) => {
  const ground = el('div', { className: 'cm-ground' })
  doc.after(el('div', { className: 'cm-layer' }, ground))

  return ground
}

export const mountComments = (
  host: CommentsHost,
  { key, lang, isOpen, address }: CommentsSetup,
): Comments => {
  const doc = document.querySelector<HTMLElement>('.doc')
  if (!doc) throw new Error('Страница не нарисована')
  const session = memory(`aw-comments:${key}`)
  const kept = session.read()

  let fresh: Fresh | null = null
  const layer: Layer = {
    host,
    isOwner: host.me.uid === OWNER,
    anchors: anchorsOf(doc),
    doc,
    ground: groundOver(doc),
    lang,
    w: interfaceWords(lang),
    threads: host.threads,
    open: isOpen ?? kept.open ?? false,
    shown: kept.shown ?? true,
    tab: 'open',
    active: kept.active ?? null,
    draft: kept.draft ?? null,
    texts: kept.texts ?? {},
    name: host.me.name,
    renaming: false,
    asking: null,
    picking: -1,
    failed: new Set(),
    address,
    get fresh() {
      return (fresh ??= freshOf(layer, key))
    },

    draw() {
      panel.update()
      if (layer.open) host.seen?.()
      layer.keep()
      requestAnimationFrame(() => marks.draw(true))
    },
    keep() {
      const { open, shown, active, draft, texts } = layer
      session.write({ open, shown, active, draft, texts })
    },
    focus(id, isField = false) {
      layer.active = id
      layer.asking = null
      layer.open = true
      layer.tab = layer.threads.find((one) => one.id === id)?.resolved ? 'done' : 'open'
      layer.draw()
      const card = panel.card(id)
      if (isField) card?.composer.focus()
      // Новый ответ в длинной ветке стоит внизу: показать надо его, а не её начало.
      setTimeout(() => {
        const answer = card?.node.querySelector('.cm-message.is-new')
        const node = answer ?? card?.node
        node?.scrollIntoView({ block: answer ? 'start' : 'nearest', behavior: scrollKind() })
      }, 60)
    },
    visit(id) {
      layer.focus(id)
      const thread = layer.threads.find((one) => one.id === id)
      if (!thread) return
      // Панель отодвигает лист, и блоки переезжают: место ищем, когда он встал.
      const moves = document.body.getAnimations().map((one) => one.finished)
      void Promise.allSettled(moves).then(() => layer.scrollTo(thread.at))
    },
    /** Снять выделение. Пустой черновик уходит совсем, начатый остаётся карточкой. */
    release() {
      if (layer.active === NEW && !layer.texts[NEW]?.trim()) {
        layer.draft = null
        delete layer.texts[NEW]
      }
      layer.active = null
      layer.asking = null
      layer.renaming = false
    },
    start(at) {
      pointer.hide()
      layer.draft = at
      delete layer.texts[NEW]
      getSelection()?.removeAllRanges()
      layer.focus(NEW, true)
    },
    dropDraft() {
      layer.draft = null
      layer.active = null
      delete layer.texts[NEW]
      layer.draw()
    },
    scrollTo(at) {
      const spot = layer.anchors.find(at)
      if (!spot) return
      // Плитка, до которой ещё не долистали, встаёт сразу: контур не ждёт её появления.
      const node = isRange(spot) ? spot.startContainer.parentElement : spot
      const tile = node?.closest('section, .stat')
      if (tile && !tile.classList.contains('is-in')) tile.classList.add('is-now', 'is-in')
      const box = spot.getBoundingClientRect()
      const room = innerWidth > 760 ? innerHeight : innerHeight * 0.34
      if (box.top >= 60 && box.bottom <= room - 40) return
      const top = box.top + scrollY - Math.max(70, (room - box.height) / 2)
      scrollTo({ top, behavior: scrollKind() })
    },
    send(id, text) {
      const message: Message = {
        id: crypto.randomUUID(),
        uid: host.me.uid,
        by: layer.name,
        time: Date.now(),
        text,
      }
      const failed = () => {
        layer.texts[id] = text
        layer.failed.add(id)
      }
      if (id !== NEW) {
        tell(
          (list) =>
            list.map((one) =>
              one.id === id ? { ...one, messages: [...one.messages, message] } : one,
            ),
          () => host.reply(id, message),
          failed,
        )

        return
      }
      const at = layer.draft
      if (!at) return
      const threadId = crypto.randomUUID()
      layer.draft = null
      layer.active = threadId
      tell(
        (list) => [...list, { id: threadId, at, messages: [message] }],
        () => host.add({ id: threadId, at, message }),
        () => {
          layer.draft = at
          layer.active = NEW
          failed()
        },
      )
    },
    change: (edit, run) => tell(edit, run),
  }

  const tell = (
    edit: (threads: Thread[]) => Thread[],
    run: () => Promise<void>,
    onFail?: () => void,
  ) => {
    const before = layer.threads
    layer.threads = edit(before)
    layer.draw()
    run().catch(() => {
      layer.threads = before
      onFail?.()
      layer.draw()
    })
  }

  const marks = marksOf(layer)
  const pointer = pointerOf(layer, marks)
  const panel = panelOf(layer, () => pointer.togglePicking())

  /**
   * Место блока меняют панель, складка, вкладка, картинка, шрифт. Пока хоть что-то на странице
   * движется, контур, метки и плюс каждый кадр встают за своим блоком; успокоилось - слежение спит.
   */
  let still = 0
  let frame = 0
  let last = ''
  const step = () => {
    marks.draw()
    pointer.place()
    const now = marks.signature() + pointer.signature()
    still = now === last ? still + 1 : 0
    last = now
    frame = still < 30 ? requestAnimationFrame(step) : 0
  }
  const settle = () => {
    still = 0
    frame ||= requestAnimationFrame(step)
  }

  const setLang = (next: Lang) => {
    layer.lang = next
    layer.w = interfaceWords(next)
    panel.setLang()
    pointer.setLang()
  }

  host.onThreads((threads) => {
    layer.threads = threads
    if (layer.active && layer.active !== NEW && !threads.some((one) => one.id === layer.active))
      layer.active = null
    layer.draw()
  })
  addEventListener('pagehide', layer.keep)
  for (const wrap of all(document, '.table-wrap')) {
    wrap.addEventListener('scroll', () => requestAnimationFrame(() => marks.draw()))
  }
  const main = doc.querySelector('main') ?? doc
  const sizes = new ResizeObserver(settle)
  for (const node of [doc, main, ...layer.anchors.blocks]) sizes.observe(node)
  for (const name of ['transitionrun', 'animationstart', 'load', 'input'])
    main.addEventListener(name, settle, true)
  addEventListener('resize', settle)
  // «5 минут назад» стареет само.
  setInterval(() => layer.open && layer.draw(), 60_000)
  void document.fonts.ready.then(() => marks.draw())
  setLang(lang)
  layer.draw()

  return {
    setLang(next) {
      setLang(next)
      layer.draw()
    },
    redraw: settle,
    open(threadId) {
      if (threadId && layer.threads.some((one) => one.id === threadId)) {
        layer.visit(threadId)

        return
      }
      layer.open = true
      layer.draw()
    },
    setAddress(next) {
      layer.address = next
      layer.draw()
    },
  }
}
