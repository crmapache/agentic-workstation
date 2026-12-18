import { ComputerError } from './computer-error'
import { LIVE_MOTION } from './computer-hand'
import type { ComputerHand } from './computer-hand'
import { isActedSince, windowsChangedAt } from './computer-seen'
import type { Seen, Glance } from './computer-seen'
import { REFOCUS_MS, REFOCUS_STEP_MS } from './computer.constants'
import { isAsSafe } from './key-target'
import type { KeyApp, KeyPort, KeyTarget } from './key-target'

/** Что решило хранилище: значение, как назвать его модели, спрашивали ли человека. */
export type SecretChoice = { value: string; what: string; asked: boolean }

/**
 * Решение хранилища по полю с фокусом (computer-secret.ts): доступ записи, вопрос человеку,
 * журнал. Отказ - SecretError, его текст уходит модели.
 */
export type SecretDecide = (target: KeyTarget, signal: AbortSignal) => Promise<SecretChoice>

/** Чем набирается секрет: клавиатура системы, взгляд на экран и рука. */
export type SecretHands = {
  keys: KeyPort
  /** pid самой IDE: её окнам секрет не печатается никогда. */
  selfPid: number
  glance: () => Glance
  /** Дождаться, пока человек отпустит мышь (ComputerHand.waitForStill). */
  still: (signal: AbortSignal) => Promise<void>
  type: (text: string, signal: AbortSignal) => Promise<void>
}

/** Руки секрета из клавиатуры системы и руки Computer Use; submit - Return после набора. */
export const secretHands = (
  keys: KeyPort,
  hand: Pick<ComputerHand, 'waitForStill' | 'type'>,
  glance: () => Glance,
  submit: boolean,
): SecretHands => ({
  keys,
  selfPid: process.pid,
  glance,
  still: (signal) => hand.waitForStill(signal),
  type: (text, signal) => hand.type(text, signal, submit),
})

const TOUCHED_AFTER =
  'The user clicked, typed or scrolled after answering the vault question, so the secret was not typed.'

const FIELD_CHANGED =
  'After the user answered the vault question, the focused field no longer hides what is typed, so the secret was not typed.'

const notBack = (app: KeyApp | null) =>
  `After the user answered the vault question, ${app ? app.name : 'the window you were typing in'} ` +
  'did not come back to the front, so the secret was not typed: the keys would go elsewhere.'

const INTO_IDE =
  'The keys would go to Agentic Workstation itself, not to the app you are working in, so the ' +
  'secret was not typed. Click the field in that app first.'

const moved = (text: string) => new ComputerError('moved', text)

/**
 * Вопрос человеку был: он нажимал карточку - в окне IDE, и тогда впереди уже IDE, или в капсуле,
 * которая фокус не берёт. Его нажатия до ответа - ответ, а не работа на экране (ADR 0173). Дальше
 * клавиатура должна снова идти туда, куда шла на снимке модели: то же приложение впереди, те же
 * окна перед клавиатурой, поле не опаснее того, по которому решали. Нет - IDE выводит приложение
 * вперёд сама и ждёт; не вышло или человек после ответа взялся за мышь - отказ, вслепую ни знака.
 */
const refocus = async (
  seen: Seen,
  before: KeyTarget,
  answered: Glance,
  hands: SecretHands,
  signal: AbortSignal,
): Promise<void> => {
  const until = LIVE_MOTION.now() + REFOCUS_MS
  let isActivated = false

  for (;;) {
    const now = hands.glance()

    if (isActedSince(answered, now)) throw moved(TOUCHED_AFTER)

    const target = hands.keys.target()
    // Приложение не узнали и тогда - сверяются только окна перед клавиатурой.
    const isBack =
      (before.app === null || target.app?.pid === before.app.pid) &&
      windowsChangedAt(seen, now, []) === null

    if (isBack && isAsSafe(target.field, before.field)) return

    const isOver = LIVE_MOTION.now() >= until

    if (isBack && isOver) throw moved(FIELD_CHANGED)

    if (!isBack) {
      if (!before.app || isOver) throw moved(notBack(before.app))

      if (!isActivated) {
        if (!hands.keys.activate(before.app)) throw moved(notBack(before.app))

        isActivated = true
      }
    }

    await LIVE_MOTION.sleep(REFOCUS_STEP_MS, signal)
  }
}

/**
 * Секрет хранилища на экран (ADR 0168, 0173), когда снимок модели уже сверен с экраном: поле с
 * фокусом, решение хранилища (может спросить человека), после вопроса - фокус туда, где он был,
 * и только тогда набор. Ответ - что набрано словами модели («password of "Gmail"»), без
 * числа знаков: длину секрета ей знать незачем.
 */
export const typeSecretAt = async (
  seen: Seen,
  hands: SecretHands,
  decide: SecretDecide,
  signal: AbortSignal,
): Promise<string> => {
  const target = hands.keys.target()

  // Клавиатура в окне самой IDE (она вышла вперёд к чату в конце прошлого хода, ADR 0130):
  // секрет лёг бы в поле чата - туда он не идёт ни с вопросом, ни без.
  if (target.app?.pid === hands.selfPid) throw moved(INTO_IDE)

  const choice = await decide(target, signal)

  if (choice.asked) {
    // Отвечая, человек вёл мышь к карточке и обратно: на Windows, где виды ввода не различить, её
    // движение после ответа считалось бы его работой. Сначала - пока отпустит.
    await hands.still(signal)
    await refocus(seen, target, hands.glance(), hands, signal)
  }

  await hands.type(choice.value, signal)

  return choice.what
}
