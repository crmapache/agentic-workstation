import { ComputerError } from './computer-error'
import type { ComputerHand } from './computer-hand'
import { parseChord } from './computer-keys'
import type { KeyChord } from './computer-keys'
import type { Point, Keymap, ElementLookup } from './computer.types'
import type { FilePanel } from './file-panel'

/**
 * Файлы на экране в проекте с замком (ADR 0302). Приложить файл приложению можно четырьмя путями: окном
 * выбора, вставкой, меню «Вставить» и перетаскиванием. Первый проходит сама IDE - с проверенной копией,
 * остальные три закрыты: что лежит в буфере и что тащит мышь, человек на карточке не видел.
 */

/** Правила файлов вызова: стол проверенных файлов процесса (AttachmentDesk). */
export type FileRules = { pasteRefusal: () => Promise<string | null> }

export type FileGuardHost = {
  panel: FilePanel
  hand: Pick<ComputerHand, 'press' | 'type' | 'pause' | 'screenText'>
  keys: Keymap
  /** Окно выбора принимает путь через «Перейти к папке» (мак) или прямо в поле имени (Windows). */
  hasGoToFolder: boolean
  elementAt: ((at: Point) => ElementLookup) | undefined
}

/** Пока лист «Перейти к папке» выезжает и пока окно находит файл. */
const SHEET_MS = 500
const FIND_MS = 700

/** Сколько ждать, пока окно выбора закроется после «Открыть». */
const CLOSE_MS = 6_000
const CLOSE_POLL_MS = 150

/** «Вставить» в меню - на языках, где его стоит узнать: сочетание клавиш держится без слов. */
const PASTE_LABEL =
  /^(?:paste|вставить|pegar|coller|einfügen|incolla|colar|plakken|wklej|yapıştır|klistra in|貼り付け|ペースト|粘贴|붙여넣기)/iu

const PANEL_IS_CLOSED_TO_YOU =
  "In this project you don't pick files in the system file dialog yourself: call attach_file with a file from check_file, and the IDE picks it. Press escape to close the dialog."

const NO_PANEL =
  "No file dialog is open in the app in front, so nothing was attached. Click the app's attach button first (check the screenshot: the dialog must be there), then call attach_file."

const refuse = (text: string) => new ComputerError('mismatch', text)

export class FileGuard {
  constructor(private readonly host: FileGuardHost) {}

  /** Клик в окно выбора или по «Вставить», когда в буфере файл. */
  async beforeClick(rules: FileRules, at: Point): Promise<void> {
    const { panel, elementAt } = this.host

    if (panel.isAt(at)) throw refuse(`${PANEL_IS_CLOSED_TO_YOU} Nothing was clicked.`)

    if (PASTE_LABEL.test(elementAt?.(at).element?.name.trim() ?? '')) await this.checkPaste(rules)
  }

  beforeTyping(): void {
    if (this.host.panel.hasFocus()) throw refuse(`${PANEL_IS_CLOSED_TO_YOU} Nothing was typed.`)
  }

  async beforeKey(rules: FileRules, chord: KeyChord): Promise<void> {
    const { panel, keys } = this.host

    if (chord.key !== keys.codes['escape'] && panel.hasFocus()) {
      throw refuse(`${PANEL_IS_CLOSED_TO_YOU} Nothing was pressed.`)
    }

    if (this.isPaste(chord)) await this.checkPaste(rules)
  }

  /**
   * Перетаскивание между приложениями несёт файл (из Finder в чат). Внутри одного - выделение, ползунок,
   * карточка на доске - идёт как обычно. Чьё место под мышью, не узнать - тоже отказ: замок не гадает.
   */
  beforeDrag(from: Point, to: Point): void {
    const appAt = (point: Point) => this.host.elementAt?.(point).element?.app ?? ''
    const source = appAt(from)
    const target = appAt(to)

    if (source && source === target) return

    throw refuse(
      `Dragging from ${source || 'an unknown app'} to ${target || 'an unknown app'} could carry a file, so nothing was dragged. In this project files are attached with attach_file, after check_file.`,
    )
  }

  /**
   * Выбрать проверенную копию в открытом окне: путь набирает рука, а не модель. Поле показало не тот путь -
   * «Открыть» не жмётся: подсказка окна могла подставить соседний файл.
   */
  async attach(path: string, name: string, signal: AbortSignal): Promise<string> {
    const { panel, hand, hasGoToFolder } = this.host

    if (!panel.hasFocus()) throw refuse(NO_PANEL)

    if (hasGoToFolder) {
      await this.press('cmd+shift+g', signal)
      await hand.pause(SHEET_MS, signal)
    } else {
      await this.press('cmd+a', signal)
    }

    await hand.type(path, signal)
    await hand.pause(SHEET_MS, signal)

    const typed = this.fieldText()

    if (typed !== null && typed.trim() !== path) {
      await this.press('escape', signal)

      throw refuse(
        'The file dialog changed the path while it was typed, so nothing was attached. Press escape until the dialog closes, open it again and call attach_file once more.',
      )
    }

    await this.press('return', signal)

    if (hasGoToFolder) {
      await hand.pause(FIND_MS, signal)
      if (panel.hasFocus()) await this.press('return', signal)
    }

    if (!(await this.isClosed(signal))) {
      throw refuse(
        `The file dialog is still open after ${name} was picked, so it is probably not attached: this app may not take such a file. Press escape to close the dialog and look at the app.`,
      )
    }

    return `Picked ${name} in the file dialog. Check on this screenshot that the app shows it, and no other file.`
  }

  /** Текст поля с фокусом; не прочесть - null: тогда верим набору. */
  private fieldText(): string | null {
    try {
      return this.host.hand.screenText()?.focused()?.text ?? null
    } catch {
      return null
    }
  }

  private async isClosed(signal: AbortSignal): Promise<boolean> {
    for (let waited = 0; waited < CLOSE_MS; waited += CLOSE_POLL_MS) {
      if (!this.host.panel.hasFocus()) return true

      await this.host.hand.pause(CLOSE_POLL_MS, signal)
    }

    return false
  }

  private press(keys: string, signal: AbortSignal): Promise<void> {
    return this.host.hand.press(parseChord(keys, this.host.keys), 1, signal)
  }

  private isPaste({ key, modifiers }: KeyChord): boolean {
    const { codes, modifiers: names } = this.host.keys
    const has = (name: string) => modifiers.some(({ code }) => code === names[name]?.code)

    return (key === codes['v'] && has('cmd')) || (key === codes['insert'] && has('shift'))
  }

  private async checkPaste(rules: FileRules): Promise<void> {
    const refusal = await rules.pasteRefusal()

    if (refusal) throw refuse(`${refusal} Nothing was pasted.`)
  }
}
