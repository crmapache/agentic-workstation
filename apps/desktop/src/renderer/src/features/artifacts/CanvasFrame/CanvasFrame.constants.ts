import type { CanvasPlace } from './CanvasFrame.types'

/** Холст открывается с начала своей первой страницы. */
export const START: CanvasPlace = { page: 'index.html', x: 0, y: 0, hash: '' }

/** Холст молчит дольше - его байтов здесь ещё нет: мост здоровается сразу, как страница загрузилась. */
export const SILENCE_MS = 1200

/** Сколько раз возвращать холст, который сам ушёл в пустоту: дальше он уходит туда каждый раз. */
export const RESCUES_MAX = 2

/** Имя снимка элемента, под которым он ложится на диск. */
export const SHOT_NAME = 'canvas-element.png'
