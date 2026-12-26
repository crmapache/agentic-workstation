import type { MouseEvent as ReactMouseEvent } from 'react'
import { useRef, useState, useCallback, useLayoutEffect } from 'react'

import { swallowEndingClick } from './drag-gesture'
import { DRAG_THRESHOLD_PX } from './drag-gesture.constants'
import { GLIDE_WAIT_MS } from './reorder-drag.constants'
import type {
  MoveItem,
  DragPoint,
  ReorderSlot,
  ReorderView,
  ReorderLayout,
} from './reorder-drag.types'
import { beforeOf } from './reorder-drag.utils'

const IDLE: ReorderView<never> = {
  signature: '',
  draggedId: null,
  droppedId: null,
  shifts: {},
}

/** Брошенное доехало до места (конец перехода сдвига) - или перехода не было вовсе. */
const afterGlide = (node: HTMLElement | undefined, then: () => void) => {
  let done = false

  const finish = () => {
    if (done) return

    done = true
    node?.removeEventListener('transitionend', handleEnd)
    window.clearTimeout(timer)
    then()
  }

  const handleEnd = (event: TransitionEvent) => {
    if (event.target === node && event.propertyName === 'transform') finish()
  }

  const timer = window.setTimeout(finish, GLIDE_WAIT_MS)

  node?.addEventListener('transitionend', handleEnd)
}

/** Берут за ручку: вкладку (role="tab") или кнопку с data-drag-handle; крестик и звезда - не ручки. */
const isHandle = (target: EventTarget): boolean => {
  const button = (target as HTMLElement).closest('button')

  return !button || button.getAttribute('role') === 'tab' || button.hasAttribute('data-drag-handle')
}

/**
 * Перестановка рукой внутри одного ряда или сетки - общий жест вкладок, кнопок полос окна
 * (useTabRowDrag) и плиток (useGridDrag); как они стоят, знает layout. Порог 4 пикселя, несомое едет
 * за рукой, не выходя за свой ряд или сетку, соседи уступают ему место переходом, у края листается
 * само; Esc - отмена. Отпустили - несомое доезжает до нового места, и только тогда порядок уходит
 * главному процессу: пришедший порядок рисует всё ровно там, где оно уже стоит, и кадр его прихода
 * идёт без переходов (data-landing) - ничто не прыгает. Клик, которым кончается жест, ничего не
 * открывает.
 */
export const useReorderDrag = <S extends ReorderSlot, V>(
  ids: readonly string[],
  move: MoveItem,
  layout: ReorderLayout<S, V>,
) => {
  const nodes = useRef(new Map<string, HTMLDivElement>())
  const latest = useRef({ ids, move })
  const settling = useRef(false)
  const [stored, setView] = useState<ReorderView<V>>(IDLE)
  const signature = ids.join()
  // Картина жеста - только для порядка, в котором он начался. Пришёл другой - кадр без
  // переходов: всё уже стоит на новых местах, и сдвиги просто снимаются.
  const view: ReorderView<V> = stored.signature === signature ? stored : IDLE
  const isLanding = stored !== IDLE && stored.signature !== signature

  useLayoutEffect(() => {
    latest.current = { ids, move }
  })

  // Кадр прихода порядка: стиль считается сразу, пока переходы выключены, - иначе браузер
  // сложил бы его со следующим и поехал бы от старых сдвигов. Потом старая картина снимается:
  // вернись ряд к тому же порядку - она бы ожила.
  useLayoutEffect(() => {
    if (!isLanding) return

    nodes.current.forEach((node) => node.getBoundingClientRect())

    const timer = window.setTimeout(() => setView(IDLE))

    return () => window.clearTimeout(timer)
  }, [isLanding])

  const register = useCallback((id: string, node: HTMLDivElement | null) => {
    if (node) nodes.current.set(id, node)
    else nodes.current.delete(id)
  }, [])

  /** Снимок в начале жеста: места по порядку. */
  const snapshot = (): S[] =>
    latest.current.ids.flatMap((id) => {
      const node = nodes.current.get(id)

      return node ? [layout.slotOf(id, node)] : []
    })

  /**
   * Отпустили: место не сменилось - всё едет назад. Сменилось - несомое доезжает до нового
   * места (соседи там уже стоят), потом порядок уходит главному; отказ - всё едет назад.
   */
  const drop = (slots: readonly S[], from: number, place: number, order: string) => {
    const id = latest.current.ids[from]

    if (place === from || !id) return setView(IDLE)

    const before = beforeOf(latest.current.ids, from, place)

    settling.current = true
    setView({
      signature: order,
      draggedId: null,
      droppedId: id,
      shifts: { ...layout.shiftsFor(slots, from, place), [id]: layout.landing(slots, from, place) },
    })

    const settle = (next: readonly string[] | null) => {
      settling.current = false

      if (!next || next.join() === order) setView(IDLE)
    }

    afterGlide(nodes.current.get(id), () => {
      // Пока ехало, порядок сменился (проект открыли или закрыли) - переставлять уже нечего.
      if (latest.current.ids.join() !== order) return settle(null)

      void latest.current.move(id, before).then(settle, () => settle(null))
    })
  }

  const onPress = (event: ReactMouseEvent<HTMLDivElement>, id: string) => {
    const area = layout.areaOf(event.currentTarget)
    const order = latest.current.ids.join()

    // Прошлое несомое ещё доезжает - ждать его.
    if (event.button !== 0 || !area || settling.current || !isHandle(event.target)) return

    const { scroller } = area
    const start: DragPoint = { x: event.clientX, y: event.clientY }
    const scrolled: DragPoint = { x: scroller.scrollLeft, y: scroller.scrollTop }
    let slots: S[] | null = null
    let from = -1
    let place = -1
    let pointer = start
    let frame = 0
    let isCancelled = false

    const update = () => {
      if (!slots) return

      const offset = layout.clamp(slots, from, {
        x: pointer.x - start.x + scroller.scrollLeft - scrolled.x,
        y: pointer.y - start.y + scroller.scrollTop - scrolled.y,
      })

      place = layout.nextPlace(slots, from, place, offset)
      setView({
        signature: order,
        draggedId: id,
        droppedId: null,
        shifts: { ...layout.shiftsFor(slots, from, place), [id]: offset },
      })
    }

    // У края листается само, пока рука там, даже если она не двигается.
    const scrollTick = () => {
      const step = layout.scrollStep(area, pointer)

      if (step.x !== 0 || step.y !== 0) {
        scroller.scrollLeft += step.x
        scroller.scrollTop += step.y
        update()
      }

      frame = requestAnimationFrame(scrollTick)
    }

    // Отмена (Esc, порядок сменился) - всё едет назад, но жест кончается только с кнопкой мыши:
    // её отпускание - тоже не клик.
    const cancel = () => {
      isCancelled = true
      cancelAnimationFrame(frame)
      setView(IDLE)
    }

    const handleMove = (moved: MouseEvent) => {
      pointer = { x: moved.clientX, y: moved.clientY }

      if (isCancelled) return
      // Порядок сменился посреди жеста (проект открыли или закрыли) - снимок уже не про него.
      if (latest.current.ids.join() !== order) return cancel()

      if (!slots) {
        const distance = layout.distance({ x: pointer.x - start.x, y: pointer.y - start.y })

        if (distance < DRAG_THRESHOLD_PX) return

        slots = snapshot()
        from = slots.findIndex((slot) => slot.id === id)
        place = from

        if (from < 0) return cancel()

        frame = requestAnimationFrame(scrollTick)
      }

      update()
    }

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
      window.removeEventListener('keydown', handleKey, true)
      cancelAnimationFrame(frame)

      if (!slots) return

      swallowEndingClick()

      // Порядок мог смениться и без движения руки - тогда места из снимка уже не про него.
      if (isCancelled || latest.current.ids.join() !== order) setView(IDLE)
      else drop(slots, from, place, order)
    }

    const handleKey = (key: KeyboardEvent) => {
      if (key.key !== 'Escape' || !slots || isCancelled) return

      key.preventDefault()
      key.stopPropagation()
      cancel()
    }

    window.addEventListener('mousemove', handleMove)
    window.addEventListener('mouseup', handleUp)
    window.addEventListener('keydown', handleKey, true)
  }

  return { register, view, isLanding, onPress }
}
