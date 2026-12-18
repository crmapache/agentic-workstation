import { judgeSend } from '../send-gate/send-check'
import { fileNamesIn, attachmentName } from '../send-gate/send-files'
import { newLines } from '../send-gate/send-news'
import { normalizeMessage } from '../send-gate/send-text'
import { ComputerError } from './computer-error'
import { toScreen } from './computer-geometry'
import type { ShotFrame } from './computer-geometry'
import type { ComputerHand } from './computer-hand'
import type { KeyChord } from './computer-keys'
import type { Point } from './computer.types'
import { clickedText } from './screen-element'
import type { ScreenText, FocusedText } from './screen-text'

/**
 * Отправка сообщения людям на экране (ADR 0240) - Computer Use. Первый набор в поле сообщения
 * запоминает переписку вокруг него (черновик разговора); send прямо перед нажатием читает поле и
 * переписку доступностью системы, сверяет их с одобренным текстом, вложениями и черновиком и
 * жмёт кнопку или клавишу без паузы между сверкой и нажатием. Приложение, которое не отдаёт
 * текст поля, отправить так нельзя - отказ, а не отправка вслепую.
 */

/** Что send просит: текст, вложения, кнопка (точка снимка и её подпись) или клавиша. */
export type ScreenSendRequest = {
  text: string
  files: string[]
  at: Point | null
  expect: string | undefined
  chord: KeyChord | null
}

/** Куда бьёт send: кнопка - её точка экрана; клавиша - никуда (сверяются окна перед ней). */
export const sendTargets =
  (request: ScreenSendRequest) =>
  (frame: ShotFrame): Point[] =>
    request.at ? [toScreen(frame, request.at.x, request.at.y)] : []

/** Переписка, какой её застал первый набор черновика, и приложение поля. */
type Draft = { app: string; lines: string[] }

/** Поля, в которых пишут сообщения: многострочное и однострочное (у Windows поле - Edit). */
const isTextField = (field: FocusedText | null): field is FocusedText =>
  field?.kind === 'area' || field?.kind === 'line'

const NO_SCREEN_TEXT =
  "This computer does not report what is in its fields, so the message can't be checked against the approved text and is not sent. Ask the user to send it."

const NO_DRAFT =
  'No message was typed in this app since the last send. Type it with type first: send compares the field with the approved text and the conversation with how it was when you started typing.'

const NOT_IN_FIELD =
  'The keyboard focus is not in a text field, so nothing was sent. Click the message field first.'

const STILL_THERE =
  'The field still holds the message, so it may not have gone. Take a screenshot and see whether it is in the conversation before anything else: never send it twice.'

/** Чтение системы без исключений: сбой доступности - «не прочесть». */
const safely = <T>(read: () => T): T | null => {
  try {
    return read()
  } catch (error) {
    console.warn('[computer] screen text failed:', error)

    return null
  }
}

/**
 * Имена файлов у поля: одобренные, которые видно в переписке сейчас, и любые имена в строках,
 * появившихся после начала черновика (новая карточка вложения). Прежние вложения переписки -
 * не лишние: они там были и до набора.
 */
const shownFiles = (before: readonly string[], after: readonly string[], files: string[]) => [
  ...fileNamesIn(newLines(before, after).join('\n')),
  ...files
    .map(attachmentName)
    .filter((name) => after.some((line) => line.toLowerCase().includes(name.toLowerCase()))),
]

export class ScreenSender {
  /** Черновики по разговорам: переписка в начале набора. */
  private readonly drafts = new Map<string, Draft>()

  constructor(private readonly hand: ComputerHand) {}

  /**
   * Перед набором: фокус в поле, где пишут, а черновика разговора для этого приложения нет -
   * запомнить переписку вокруг поля. Набор в другом приложении начинает новый черновик.
   */
  beforeTyping(key: string): void {
    const screen = this.hand.screenText()
    const field = screen && safely(() => screen.focused())

    if (!screen || !isTextField(field) || this.drafts.get(key)?.app === field.app) return

    const lines = safely(() => screen.conversation())

    if (lines) this.drafts.set(key, { app: field.app, lines })
  }

  /** Разговор закрыт: его черновик больше не нужен. */
  forget(key: string): void {
    this.drafts.delete(key)
  }

  /** Отправить по запросу: сверка, нажатие, что стало с полем. Ответ - словами для модели. */
  async send(
    key: string,
    frame: ShotFrame,
    request: ScreenSendRequest,
    signal: AbortSignal,
  ): Promise<string> {
    const screen = this.hand.screenText()

    if (!screen) throw new ComputerError('failed', NO_SCREEN_TEXT)

    const field = safely(() => screen.focused())

    if (!isTextField(field)) throw new ComputerError('mismatch', NOT_IN_FIELD)

    if (field.text === null) {
      throw new ComputerError(
        'mismatch',
        `${field.app || 'This app'} does not report the text of its message field, so it can't be checked against the approved text. Nothing was sent: ask the user to send it.`,
      )
    }

    const draft = this.drafts.get(key)

    if (!draft || draft.app !== field.app) throw new ComputerError('mismatch', NO_DRAFT)

    const verify = () => this.verify(screen, draft, request)

    verify()

    let said = ''

    if (request.at) {
      const point = toScreen(frame, request.at.x, request.at.y)
      const seen = await this.hand.click(
        point,
        frame.display.bounds,
        { button: 'left', count: 1, modifiers: [], expect: request.expect, beforePress: verify },
        signal,
      )

      said = clickedText(seen, request.at)
    } else if (request.chord) {
      verify()
      await this.hand.pressToSend(request.chord, signal)
      said = 'Pressed the send key.'
    }

    const after = safely(() => screen.focused())

    if (after?.text && normalizeMessage(after.text) === normalizeMessage(request.text)) {
      return `${said} ${STILL_THERE}`
    }

    this.drafts.delete(key)

    return `${said} Sent: the message field no longer holds it.`
  }

  /** Сверка прямо перед нажатием; не то - отказ без нажатия. */
  private verify(screen: ScreenText, draft: Draft, request: ScreenSendRequest): void {
    const field = safely(() => screen.focused())
    const lines = safely(() => screen.conversation())

    if (!isTextField(field) || field.text === null || !lines) {
      throw new ComputerError(
        'mismatch',
        `The message field or the conversation around it can't be read now, so nothing was sent. ${NOT_IN_FIELD}`,
      )
    }

    const verdict = judgeSend({
      approved: request.text,
      field: field.text,
      files: request.files,
      shownFiles: shownFiles(draft.lines, lines, request.files),
      unnamedPreviews: 0,
      before: draft.lines,
      after: lines,
    })

    if (verdict.ok) return

    // Новое модель теперь видела - в ответе отказа; следующая отправка сравнит уже с ним.
    if (verdict.isNews) draft.lines = [...draft.lines, ...lines]

    throw new ComputerError('mismatch', verdict.reason)
  }
}
