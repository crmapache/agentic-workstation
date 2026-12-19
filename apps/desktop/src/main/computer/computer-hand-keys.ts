import type { Motion } from '../browser/human-motion'
import { holdMs, keyGapMs } from '../browser/human-motion'
import { isMultiline, normalizeBreaks, multilineSubmitRefused } from '../browser/typed-lines'
import { ComputerError, asComputerError } from './computer-error'
import { parseChord } from './computer-keys'
import type { KeyChord } from './computer-keys'
import { pieces } from './computer-text'
import { TYPE_RHYTHM_MAX, MODIFIER_LEAD_MS } from './computer.constants'
import type { Keymap, Modifier, InputDriver, PasteSession } from './computer.types'
import { refuseSendKey, refuseSendSubmit } from './screen-send-guards'

const KEYS_TAKEN =
  'The user pressed a key or the mouse button while you were typing, so typing stopped partway: ' +
  'the focus may have moved to another window. Take a screenshot before you go on.'

/**
 * Что клавиатуре руки нужно от самой руки: достанет ли ввод до окна в фокусе (reach), запомнить,
 * где курсор перед набором (mark), и проверить, не взял ли мышь человек (guard).
 */
export type HandKeysHooks = {
  reach: () => void
  mark: () => void
  guard: () => void
  /** Return и submit в поле сообщения отказывают: отправку держит код (ADR 0240, 0247). */
  guardsSends: () => boolean
}

/**
 * Клавиатура руки агента (ADR 0057): текст ритмом и темпом системы, вставки, сочетания и
 * модификаторы своими клавишами. Отдельно от мыши: у мыши на маке своя стрелка ИИ (ADR 0139), а
 * клавиатура у системы одна.
 */
export class HandKeys {
  constructor(
    private readonly input: InputDriver,
    private readonly motion: Motion,
    private readonly keys: Keymap,
    private readonly hooks: HandKeysHooks,
  ) {}

  /**
   * Текст в то, что сейчас в фокусе. Есть у системы буфер для руки (Windows) - текст вставляется:
   * знаки по одному Windows доставляет занятому приложению вперемешку (ADR 0058). Не взяло
   * вставку - дальше знаками: короткий текст - ритмом руки, длинный - темпом системы. Перевод
   * строки - Shift+Return (пустая строка - два), табуляция - Tab, и между вставками тоже: голый
   * Return в мессенджере отправил бы сообщение на полуслове (ADR 0095). submit - Return после
   * текста, только однострочного. Человек кликнул или нажал клавишу посреди набора - фокус мог
   * уйти, и набор обрывается.
   */
  async type(text: string, signal: AbortSignal, submit = false): Promise<void> {
    const typed = normalizeBreaks(text)
    const isRhythm = typed.length <= TYPE_RHYTHM_MAX

    // submit в поле сообщения - отправка вслепую: там, где её держит код, - только send (ADR 0247).
    if (submit && this.hooks.guardsSends()) refuseSendSubmit(this.input)

    if (submit && isMultiline(typed)) {
      throw new ComputerError(
        'failed',
        multilineSubmitRefused('send it with send once the user approves it'),
      )
    }

    this.hooks.reach()
    this.hooks.mark()

    const paste = (await this.input.clipboard?.open()) ?? null
    let isPasting = paste !== null

    try {
      for (const run of pieces(typed, Infinity)) {
        this.checkKeyboard(signal)
        this.hooks.guard()

        if (run === '\n' || run === '\t') {
          const chord: KeyChord =
            run === '\n'
              ? parseChord('shift+return', this.keys)
              : { modifiers: [], key: this.keys.tabKey }

          await this.hit(chord, signal)
          await this.motion.sleep(this.gap(run, isRhythm), signal)
          continue
        }

        if (isPasting && paste) isPasting = await this.paste(paste, run, signal)
        if (!isPasting) await this.keyIn(run, isRhythm, signal)
      }
    } finally {
      await paste?.close()
    }

    if (submit) {
      await this.motion.sleep(this.gap(typed.at(-1) ?? '', isRhythm), signal)
      this.checkKeyboard(signal)
      await this.tap(this.keys.returnKey, 0, signal)
    }
  }

  /**
   * Сочетание клавиш repeat раз, как его жмёт человек: модификаторы - своими клавишами, клавиша
   * между ними держится как у руки. Один модификатор без клавиши - он сам нажат и отпущен.
   */
  async press(
    chord: KeyChord,
    repeat: number,
    signal: AbortSignal,
    isSending = false,
  ): Promise<void> {
    const { sleep, random } = this.motion

    // Return при набранном в поле сообщения отправил бы его - где отправку держит код, только через
    // send (ADR 0247).
    if (!isSending && this.hooks.guardsSends()) refuseSendKey(chord, this.keys, this.input)

    this.hooks.reach()

    for (let time = 0; time < repeat; time += 1) {
      if (time > 0) await sleep(keyGapMs('', random, this.motion.pace), signal)

      this.checkKeyboard(signal)
      await this.hit(chord, signal)
    }
  }

  /** Вставить кусок текста: в буфер, cmd+v (на Windows - Ctrl+V), взяло ли приложение. */
  private async paste(session: PasteSession, text: string, signal: AbortSignal): Promise<boolean> {
    if (!(await session.offer(text))) return false

    await this.hit(parseChord('cmd+v', this.keys), signal)

    return session.taken(signal)
  }

  /** Сочетание один раз: модификаторы своими клавишами вокруг клавиши (её может не быть). */
  private hit(chord: KeyChord, signal: AbortSignal): Promise<void> {
    return this.holding(chord.modifiers, signal, (flags) =>
      chord.key === null ? Promise.resolve() : this.tap(chord.key, flags, signal),
    )
  }

  /** Текст знаками: короткий - по одному ритмом руки, длинный - кусками темпом системы. */
  private async keyIn(text: string, isRhythm: boolean, signal: AbortSignal): Promise<void> {
    const { holdMs, chunk } = this.input.typing
    let previous = ''

    for (const piece of pieces(text, isRhythm ? 1 : chunk)) {
      this.checkKeyboard(signal)
      this.hooks.guard()

      if (holdMs > 0) {
        this.input.text(piece, 'down')
        // Знак отпускают всегда, как и клавишу.
        await this.motion.sleep(holdMs).finally(() => this.input.text(piece, 'up'))
      } else {
        this.input.text(piece, 'tap')
      }

      await this.motion.sleep(this.gap(previous, isRhythm), signal)
      previous = piece
    }
  }

  /** Пауза после знака: ритм руки, но не короче, чем нужно системе. */
  private gap(previous: string, isRhythm: boolean): number {
    const { gapMs } = this.input.typing

    return isRhythm
      ? Math.max(keyGapMs(previous, this.motion.random, this.motion.pace), gapMs)
      : gapMs
  }

  private async tap(code: number, flags: number, signal: AbortSignal): Promise<void> {
    this.input.key(code, true, flags)
    // Клавишу отпускают всегда - иначе она осталась бы зажатой у человека.
    await this.motion.sleep(holdMs(this.motion.random, this.motion.pace), signal).finally(() => {
      this.input.key(code, false, flags)
    })
  }

  /**
   * Держать модификаторы, пока идёт работа: нажать по одному, отпустить в обратном порядке -
   * всегда, и при обрыве. Флаг одного события без отпускания клавиши macOS запоминает как
   * зажатый: следующий набор стал бы сочетаниями, у человека тоже.
   */
  async holding(
    modifiers: readonly Modifier[],
    signal: AbortSignal,
    work: (flags: number) => Promise<void>,
  ): Promise<void> {
    const pressed: Modifier[] = []
    let flags = 0

    try {
      for (const modifier of modifiers) {
        flags |= modifier.flag
        this.input.key(modifier.code, true, flags)
        pressed.push(modifier)
        await this.motion.sleep(MODIFIER_LEAD_MS, signal)
      }

      await work(flags)
    } finally {
      for (const modifier of pressed.reverse()) {
        flags &= ~modifier.flag
        this.input.key(modifier.code, false, flags)
      }
    }
  }

  /**
   * Перед каждым знаком и сочетанием: вызов не оборван, человек не зажал кнопку мыши и
   * модификатор. ⌘Tab, ⌘Space и клик уводят фокус - набор продолжился бы в чужом окне, а перевод
   * строки там - это Return, в мессенджере - отправка. Свои модификаторы рука здесь не держит.
   */
  private checkKeyboard(signal: AbortSignal): void {
    if (signal.aborted) throw asComputerError(signal)

    if (this.input.isButtonHeld() || this.input.heldFlags() !== 0) {
      throw new ComputerError('interrupted', KEYS_TAKEN)
    }
  }
}
