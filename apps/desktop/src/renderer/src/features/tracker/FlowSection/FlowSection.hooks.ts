import { useRef, useState, useEffect, useLayoutEffect } from 'react'

import type { RowSize, RowSpan, RowStart, RowReveal } from './FlowSection.types'
import { spanInView, rowStartKey, columnAlignedLeft } from './FlowSection.utils'

/** Поле дорожки ряда слева (ADR 0223): колонки встают не к краю листа, а на это поле от него. */
const insetOf = (track: HTMLElement): number =>
  Number.parseFloat(getComputedStyle(track).paddingInlineStart) || 0

/**
 * Колонки ряда (группы и место новой) от начала содержимого дорожки: прокрутка на start ставит
 * колонку на поле дорожки от края ряда, а не вплотную к нему.
 */
const spansOf = (node: HTMLElement, track: HTMLElement): RowSpan[] => {
  const origin = node.getBoundingClientRect().left - node.scrollLeft + insetOf(track)

  return Array.from(track.children).map((child) => {
    const box = child.getBoundingClientRect()

    return { start: box.left - origin, end: box.right - origin }
  })
}

/** Колонка цели: группа, место новой в конце ряда или первая колонка. */
const targetSpan = (track: HTMLElement, spans: RowSpan[], start: RowStart): RowSpan | null => {
  if (start?.kind === 'end') return spans.at(-1) ?? null
  if (start?.kind !== 'group') return spans[0] ?? null

  const column = track.querySelector(`[data-group-column="${CSS.escape(start.id)}"]`)
  const index = Array.from(track.children).findIndex((child) => child === column)

  return spans[index] ?? null
}

/**
 * Куда встать ряду к цели start: к её колонке, 'end' - в конец ряда. Место - всегда начало
 * колонки: у левого края ряда она видна целиком. keepInView - колонка уже видна целиком, ряд не
 * трогать (null). Иначе - левый край прокрутки.
 */
const placeOf = (
  node: HTMLElement,
  track: HTMLElement,
  start: RowStart,
  keepInView: boolean,
): number | null => {
  const spans = spansOf(node, track)
  const target = targetSpan(track, spans, start)
  const max = Math.max(0, node.scrollWidth - node.clientWidth)
  // Видно целиком - между полями дорожки с обеих сторон, а не по самый край ряда.
  const width = node.clientWidth - 2 * insetOf(track)

  if (keepInView && target && spanInView(target, node.scrollLeft, width)) return null

  const wanted = start?.kind === 'end' ? max : (target?.start ?? 0)

  return columnAlignedLeft(
    spans.map((span) => span.start),
    wanted,
    max,
  )
}

/** Что ряд помнит между отрисовками; правят его обработчики и наблюдатель, а не React. */
type RowMemory = {
  start: RowStart
  /** Колонка, которую просят показать, пока ряд к ней не встал: важнее работы. */
  reveal: RowStart
  /** Цель, к которой ряд встал последней постановкой. */
  placedKey: string
  isShown: boolean
  /** Двигал ли ряд человек с тех пор, как ряд встал к работе: тогда ряд за работой не идёт. */
  touched: boolean
  /**
   * Свои записи в ряд и двойник: их эхо-событие не пишется обратно, иначе запоздавшее эхо
   * откатывало бы ряд на шаг назад посреди прокрутки трекпадом. placed - своя постановка ряда:
   * её эхо - не движение человека. NaN - своей записи нет (isEcho).
   */
  echo: RowEcho
}

type RowEcho = { row: number; bar: number; placed: number }

/** Поставить прокрутку узла и вернуть, где он встал на деле: у краёв браузер её обрезает. */
const writeLeft = (node: HTMLElement, left: number): number => {
  node.scrollLeft = left

  return node.scrollLeft
}

/**
 * Своё ли событие прокрутки: узел стоит там, куда его поставил наш код (echo[key]). Стоит в
 * другом месте - его сдвинули мимо нас, и запись забывается. Иначе возврат человека на то же место
 * позже приняли бы за эхо и проглотили: ряд открылся у начала, двойник запомнил ноль, и полоса,
 * дотянутая мышью до края, оставляла ряд в паре шагов от него, с обрезанными карточками.
 */
const isEcho = (echo: RowEcho, key: keyof RowEcho, left: number): boolean => {
  if (Math.abs(left - echo[key]) < 1) return true

  echo[key] = Number.NaN

  return false
}

/**
 * Поставить ряд к цели из памяти (keepInView - только если её колонки не видно). Показанную колонку
 * ряд держит, как место, выбранное человеком: за работой он с неё не уходит.
 */
const placeRow = (
  node: HTMLElement,
  track: HTMLElement,
  memory: RowMemory,
  keepInView: boolean,
) => {
  const left = placeOf(node, track, memory.reveal ?? memory.start, keepInView)

  memory.touched = memory.reveal !== null
  memory.reveal = null
  memory.placedKey = rowStartKey(memory.start)

  if (left === null) return

  memory.echo.placed = writeLeft(node, left)
}

/**
 * Прокрутка ряда групп. Родная полоса ряда спрятана: под рядом её двойник, прибитый к низу
 * страницы, пока низ потока ниже края (sticky), - листать можно, не доезжая до конца потока.
 * Ряд и двойник двигают друг друга. Каждый раз, когда ряд появляется на экране (открыли вид,
 * сменили проект, развернули поток), он встаёт к start. Пока человек ряд не двигал, ряд идёт за
 * работой и на экране: цель сменилась (в пустой поток добавили карточки, колонку закрыли), а её
 * колонки не видно - ряд встаёт к ней. Иначе неделя, показанная пустой, так и стояла у пустых
 * выходных, а её карточки оставались за левым краем. reveal - колонка с карточкой, которую просят
 * показать (ADR 0264): ряд встаёт к ней, даже если его двигали, и остаётся там.
 */
export const useRowScroll = (start: RowStart, reveal: RowReveal | null) => {
  const row = useRef<HTMLDivElement | null>(null)
  const track = useRef<HTMLDivElement | null>(null)
  const bar = useRef<HTMLDivElement | null>(null)
  const startKey = rowStartKey(start)
  const memory = useRef<RowMemory>({
    start,
    reveal: null,
    placedKey: startKey,
    isShown: false,
    touched: false,
    echo: { row: Number.NaN, bar: Number.NaN, placed: Number.NaN },
  })
  const [size, setSize] = useState<RowSize>({ view: 0, content: 0 })
  const overflows = size.content > size.view + 1

  useLayoutEffect(() => {
    memory.current.start = start
  })

  // Вид середины окна, однажды открытый, остаётся смонтированным и прячется: ряд, у которого
  // была нулевая ширина и появилась, - это вид открыли снова, и ряд встаёт к работе.
  useEffect(() => {
    const node = row.current
    const content = track.current
    const state = memory.current

    if (!node || !content) return

    const observer = new ResizeObserver(() => {
      const shown = node.clientWidth > 0

      if (shown && !state.isShown) placeRow(node, content, state, false)

      state.isShown = shown
      setSize({ view: node.clientWidth, content: node.scrollWidth })
    })

    observer.observe(node)
    observer.observe(content)

    return () => observer.disconnect()
  }, [])

  // Работа в потоке переехала, пока ряд на экране и человек его не двигал, - ряд за ней.
  useLayoutEffect(() => {
    const state = memory.current

    if (!row.current || !track.current || startKey === state.placedKey) return
    if (!state.isShown || state.touched) return

    placeRow(row.current, track.current, state, true)
  }, [startKey])

  // Просьба показать карточку этого ряда (карточку тем временем перенесли в другую колонку - ряд
  // за ней). Ряд ещё не на экране (поток только раскрыли, вид был спрятан) - встанет, когда появится.
  const request = reveal?.request ?? null
  const revealId = reveal?.groupId ?? null

  useLayoutEffect(() => {
    const state = memory.current

    if (!request || !revealId || !row.current || !track.current) return

    state.reveal = { kind: 'group', id: revealId }

    if (state.isShown) placeRow(row.current, track.current, state, true)
  }, [request, revealId])

  // Двойник появляется позже ряда (когда ряд перерос ширину) - встаёт туда, где ряд уже стоит.
  useLayoutEffect(() => {
    if (!overflows || !bar.current || !row.current) return

    memory.current.echo.bar = writeLeft(bar.current, row.current.scrollLeft)
  }, [overflows])

  // Обе проверки эха - до выхода: каждая забывает свою запись, если ряд ушёл с её места.
  const handleRowScroll = () => {
    const { echo } = memory.current
    const left = row.current?.scrollLeft ?? 0
    const fromBar = isEcho(echo, 'row', left)
    const placed = isEcho(echo, 'placed', left)

    if (!fromBar && !placed) memory.current.touched = true
    if (!bar.current || fromBar) return

    echo.bar = writeLeft(bar.current, left)
  }
  const handleBarScroll = () => {
    const { echo } = memory.current
    const left = bar.current?.scrollLeft ?? 0
    const own = isEcho(echo, 'bar', left)

    if (!row.current || own) return

    memory.current.touched = true
    echo.row = writeLeft(row.current, left)
  }

  return { row, track, bar, size, overflows, handleRowScroll, handleBarScroll }
}
