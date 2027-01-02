import { basename } from 'node:path'

import type { ComputerActionKind } from '@shared/computer'
import type { Tool } from '@modelcontextprotocol/sdk/types.js'

import { numberArg, booleanArg, ArgumentError } from '../native-tools'
import type { NativeCall } from '../native-tools'
import { guardsSends } from '../../outbound-gate'
import { isMultiline, multilineSubmitRefused } from '../../../browser/typed-lines'
import type { DeskCall, DeskStep } from '../../../computer/computer-desk.types'
import { parseChord, KeyNameError } from '../../../computer/computer-keys'
import type { KeyChord } from '../../../computer/computer-keys'

/** Чей вызов: разговор, а без него - процесс. По этому ключу стол знает, кто держит компьютер. */
export const deskKey = (call: NativeCall): string =>
  call.launch?.conversationId ?? call.launch?.id ?? 'no-launch'

/**
 * Вызов инструмента → вызов стола: ключ разговора, подпись для отказа «занято» - проект разговора,
 * чья это работа (провайдер и проект) и шаг - капсуле.
 */
export const deskCall = (call: NativeCall, step: DeskStep): DeskCall => ({
  key: deskKey(call),
  label: call.launch?.projectPath ? basename(call.launch.projectPath) : 'Agentic Workstation',
  owner: {
    provider: call.launch?.provider ?? null,
    projectPath: call.launch?.projectPath ?? '',
  },
  step,
  signal: call.signal,
  guardsSends: guardsSends(call.launch?.outbound),
  files: call.files ?? undefined,
})

/** Слова модели о шаге не длиннее этого: строка капсулы одна. */
const INTENT_MAX = 120

/**
 * Шаг для строки капсулы: слова модели о нём (intent), а без них - само действие, которое окно
 * назовёт своими словами; detail - клавиши, приложение, направление. Набираемый текст в detail
 * не идёт: им бывает пароль, а капсулу видно на экране.
 */
export const stepOf = (
  args: Record<string, unknown>,
  action: ComputerActionKind,
  detail = '',
): DeskStep => {
  const intent =
    typeof args['intent'] === 'string' ? args['intent'].replace(/\s+/g, ' ').trim() : ''

  return intent
    ? { kind: 'intent', text: intent.slice(0, INTENT_MAX) }
    : { kind: 'action', action, detail }
}

/** Пиксель снимка - точка в его пределах (шире не бывает: снимок не больше 1568). */
const COORDINATE = { min: 0, max: 10_000, fallback: Number.NaN }

/** Точка снимка из аргументов: обе координаты обязательны. */
export const pointArg = (args: Record<string, unknown>, x = 'x', y = 'y') => {
  const point = { x: numberArg(args, x, COORDINATE), y: numberArg(args, y, COORDINATE) }

  if (Number.isNaN(point.x) || Number.isNaN(point.y)) {
    throw new ArgumentError(`"${x}" and "${y}" are required: pixels of your latest screenshot`)
  }

  return point
}

/**
 * Текст для набора как есть: пробел, перевод строки и табуляция - тоже текст (stringArg их
 * отбросил бы как пустоту). Пустой - ошибка.
 */
const textArg = (args: Record<string, unknown>): string => {
  const value = args['text']

  if (typeof value !== 'string' || value === '') {
    throw new ArgumentError('"text" is required: the characters to type')
  }

  return value
}

/**
 * Текст и submit инструмента type. Многострочный текст с submit - отказ до всякого действия
 * (ADR 0095): такое сообщение ушло бы одним вызовом, и модель не увидела бы, как легли строки.
 */
export const typeArgs = (args: Record<string, unknown>): { text: string; submit: boolean } => {
  const text = textArg(args)
  const submit = booleanArg(args, 'submit', false)

  if (submit && isMultiline(text)) {
    throw new ArgumentError(multilineSubmitRefused('send it with send once the user approves it'))
  }

  return { text, submit }
}

/** Сочетание клавиш: пусто - null, неизвестное имя - понятная модели ошибка. */
export const chordArg = (value: string | undefined): KeyChord | null => {
  if (!value?.trim()) return null

  try {
    return parseChord(value)
  } catch (error) {
    if (error instanceof KeyNameError) throw new ArgumentError(error.message)

    throw error
  }
}

/**
 * Подпись того, что модель хочет нажать (ADR 0119): нет - пусто; пустая - ошибка, молча нажать
 * без сверки, которую модель попросила, нельзя.
 */
export const expectArg = (args: Record<string, unknown>): { expect?: string } => {
  const value = args['expect']

  if (value === undefined || value === null) return {}

  if (typeof value !== 'string' || !value.trim()) {
    throw new ArgumentError(
      '"expect" must be the label you mean to click, like "Save" (a non-empty string)',
    )
  }

  return { expect: value.trim() }
}

/** Один из вариантов; нет - значение по умолчанию. */
export const oneOfArg = <T extends string>(
  args: Record<string, unknown>,
  key: string,
  options: readonly T[],
  fallback: T,
): T => {
  const value = args[key]

  if (value === undefined || value === null || value === '') return fallback

  if (typeof value === 'string' && (options as readonly string[]).includes(value)) return value as T

  throw new ArgumentError(`"${key}" must be one of: ${options.join(', ')}`)
}

export const POINT_PROPERTIES = {
  x: { type: 'number', description: 'X in pixels of your latest screenshot.' },
  y: { type: 'number', description: 'Y in pixels of your latest screenshot.' },
} as const

/**
 * Поле каждого инструмента: зачем шаг, словами для человека. Он видит их в капсуле внизу экрана,
 * пока рука действует, - иначе там только «Clicking», а что и зачем, неясно.
 */
const INTENT_PROPERTY = {
  type: 'string',
  description:
    'What this step is for, a few words in the language of the conversation, like "Opening the File menu". The user sees it on screen while you work.',
}

/**
 * Поле каждого инструмента: этот вызов - последний (ADR 0253). Экран возвращается человеку сразу, а
 * не когда модель допишет ответ.
 */
export const DONE_PROPERTY = {
  type: 'boolean',
  description:
    'true on the call you expect to be your last one on the screen for now: the screen and the window they were in go back to the user right after it. Need it again - just call again.',
}

/** Схема входа инструмента; у каждого есть необязательные intent - строка капсулы - и done. */
export const schema = (
  properties: Record<string, object>,
  required: string[] = [],
): Tool['inputSchema'] => ({
  type: 'object',
  properties: { ...properties, intent: INTENT_PROPERTY, done: DONE_PROPERTY },
  ...(required.length ? { required } : {}),
})
