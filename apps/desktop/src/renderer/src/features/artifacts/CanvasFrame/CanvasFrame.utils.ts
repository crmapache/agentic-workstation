import { isRecord } from '@shared/records'
import type { ShotArea } from '@shared/ipc/artifacts.contract'

import type { FromCanvas, PickedElement } from '@agentic-workstation/artifact-kit/canvas/messages'

/** Сколько видно вокруг элемента: по голой кнопке не понять, где она стоит. */
const AROUND = 32
const LEAST = { width: 360, height: 220 }
/** Пауза между буквами короче - человек ещё печатает. */
const TYPING_MS = 1000

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const boxOf = (value: unknown): PickedElement['box'] | null => {
  if (!isRecord(value)) return null
  const { x, y, width, height } = value

  return isNumber(x) && isNumber(y) && isNumber(width) && isNumber(height)
    ? { x, y, width, height }
    : null
}

const elementOf = (value: unknown): PickedElement | null => {
  if (!isRecord(value)) return null
  const { name, selector, text, inside } = value
  const box = boxOf(value['box'])
  if (!box || !isText(name, 200) || !isText(selector, 500) || !isText(text, 400)) return null
  if (!Array.isArray(inside) || inside.length > 8) return null
  const above = inside.filter((one): one is string => isText(one, 120))

  return { name, selector, text, inside: above, box }
}

/** Сообщение холста, каким его можно верить: внутри чужой скрипт, и он пришлёт что угодно. */
export const canvasMessage = (data: unknown): FromCanvas | null => {
  if (!isRecord(data)) return null

  switch (data['aw']) {
    case 'ready':
      return isText(data['page'], 500) ? { aw: 'ready', page: data['page'] } : null
    case 'pick-off':
      return { aw: 'pick-off' }
    case 'picked': {
      const element = elementOf(data['element'])

      return element && { aw: 'picked', element }
    }
    case 'link':
      return isText(data['href'], 4000) && /^(https?|mailto):/i.test(data['href'])
        ? { aw: 'link', href: data['href'] }
        : null
    case 'place': {
      const { page, x, y, hash } = data

      return isText(page, 500) && isNumber(x) && isNumber(y) && isText(hash, 500)
        ? { aw: 'place', page, x, y, hash }
        : null
    }
    default:
      return null
  }
}

/** Отрезок длиной не меньше least, с полями вокруг элемента, целиком внутри фрейма. */
const span = (start: number, size: number, least: number, from: number, whole: number) => {
  const length = Math.min(whole, Math.max(least, size + 2 * AROUND))
  const at = start + size / 2 - length / 2

  return { at: Math.min(from + whole - length, Math.max(from, at)), length }
}

/**
 * Какой кусок окна снять вокруг элемента. Холст «как на мониторе» в узкой середине уменьшен, поэтому его точки
 * переводятся в точки окна.
 */
export const shotArea = (
  frame: { x: number; y: number; width: number; height: number },
  canvasWidth: number,
  box: PickedElement['box'],
): ShotArea => {
  const scale = canvasWidth > 0 ? frame.width / canvasWidth : 1
  const across = span(frame.x + box.x * scale, box.width * scale, LEAST.width, frame.x, frame.width)
  const down = span(
    frame.y + box.y * scale,
    box.height * scale,
    LEAST.height,
    frame.y,
    frame.height,
  )

  return { x: across.at, y: down.at, width: across.length, height: down.length }
}

/**
 * Сам ли человек перевёл фокус в холст. Скрипт холста тоже умеет его брать, и буквы, набранные в чате, уходили
 * бы ему. Нажатие внутри холста окну не видно, и мышь над чужим фреймом - не всегда, поэтому «нет» говорится в
 * одном случае: человек печатает прямо сейчас, мышь не трогал и клавишей Tab не уходил.
 */
export const isOwnFocus = (now: {
  /** После последней клавиши мышь двигалась по окну. */
  hasMoved: boolean
  /** Сколько прошло с последней клавиши в самом окне. */
  sinceKey: number
  lastKey: string
}): boolean => now.sinceKey > TYPING_MS || now.hasMoved || now.lastKey === 'Tab'
