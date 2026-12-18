import { isSendLabel, sendKeyRefused, sendClickRefused } from '../send-gate/send-labels'
import { ComputerError } from './computer-error'
import type { KeyChord } from './computer-keys'
import type { Keymap, InputDriver, ElementLookup } from './computer.types'
import { screenLabel } from './screen-element'
import { isFilledArea } from './screen-text'
import type { FocusedText } from './screen-text'

/**
 * Обычные действия Computer Use не отправляют сообщение людям (ADR 0240): это делает только send,
 * сверив поле, вложения и переписку прямо перед нажатием. Здесь закрываются пути в обход: клик
 * по кнопке отправки и Return при набранном тексте в многострочном поле с фокусом, submit в таком
 * поле. Однострочное поле (поиск, адрес, Spotlight) Return не трогает: там он не отправляет
 * людям, а открывает и ищет.
 */

/** Поле с фокусом; система не умеет или сбой - null (отправку это не открывает). */
export const focusedOf = (input: InputDriver): FocusedText | null => {
  try {
    return input.screenText?.focused() ?? null
  } catch (error) {
    console.warn('[computer] focused field lookup failed:', error)

    return null
  }
}

/** Отправило бы сочетание набранное: Return (Enter) без Shift - с ⌘, Ctrl или без них. */
export const sendsByKey = (chord: KeyChord, keys: Keymap): boolean =>
  chord.key === keys.returnKey &&
  !chord.modifiers.some((modifier) => modifier.code === keys.modifiers['shift']?.code)

/** Обычный клик по кнопке отправки, когда в поле с фокусом набран текст. */
export const refuseSendClick = (seen: ElementLookup, input: InputDriver): void => {
  if (!seen.element || !isSendLabel(seen.element.name)) return

  if (isFilledArea(focusedOf(input))) {
    throw new ComputerError(
      'mismatch',
      `${sendClickRefused(screenLabel(seen.element))} Nothing was clicked.`,
    )
  }
}

/** Return при набранном тексте в многострочном поле с фокусом. */
export const refuseSendKey = (chord: KeyChord, keys: Keymap, input: InputDriver): void => {
  if (sendsByKey(chord, keys) && isFilledArea(focusedOf(input))) {
    throw new ComputerError('mismatch', `${sendKeyRefused('Return')} Nothing was pressed.`)
  }
}

/** submit в многострочном поле - сообщение одним слепым вызовом. */
export const refuseSendSubmit = (input: InputDriver): void => {
  if (focusedOf(input)?.kind === 'area') {
    throw new ComputerError(
      'mismatch',
      'submit would send this message to other people in one blind step. Nothing was typed: type it without submit, then send it with the send tool after the user approves the text.',
    )
  }
}
