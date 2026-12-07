import type { KeyboardEvent } from 'react'

import {
  joinLines,
  neighbourAt,
  anchorBefore,
  lineBreakBefore,
  extendPastAnchor,
} from './field-anchors'
import type { ChipRegistry } from './field-chips'
import { removeChip } from './field-chips'
import { insertAtRange, placeCaretBeside } from './field-dom'
import { pickedChip } from './field-pointer'
import type { Field } from './field.types'

/** Буква по месту клавиши или по символу: ⌘Z работает и в другой раскладке. */
export const isLetter = (event: KeyboardEvent, letter: string) =>
  event.code === `Key${letter.toUpperCase()}` || event.key.toLowerCase() === letter

/**
 * Клавиши поля с чипами, общие у поля сообщения и своего ответа на вопрос: подсвеченный чип
 * (стрелки, Backspace) и своя история отмен - браузерная чипов не видит. true - клавиша их.
 */
export const fieldOwnKey = (event: KeyboardEvent<HTMLDivElement>, field: Field): boolean => {
  if (field.handleChipKey(event.nativeEvent)) return true
  if (!(event.metaKey || event.ctrlKey) || !(isLetter(event, 'z') || isLetter(event, 'y'))) {
    return false
  }

  event.preventDefault()

  if (isLetter(event, 'y') || event.shiftKey) field.redo()
  else field.undo()

  return true
}

/**
 * Перенос строки (Shift+Enter) - командой браузера: свой узел через Range теряет каретку, а
 * insertText с переводом строки делит поле на блоки. Прямо перед чипом - своим узлом: там
 * команда браузера ставила два переноса (место перед нередактируемым чипом в начале строки
 * Chromium не держит и добавляет пустую строку под каретку), и чип уезжал на две строки вниз.
 * Каретку перед чипом на новой строке держит опора (field-anchors), её ставит правка поля.
 */
export const insertLineBreak = (field: Field): void => {
  const root = field.fieldRef.current
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  const inField = root && range?.collapsed && root.contains(range.startContainer)
  const next = inField ? neighbourAt(root, range.startContainer, range.startOffset, 'after') : null

  if (!root || !selection || !range || !next || !field.registry.chipOf(next)) {
    document.execCommand('insertLineBreak')

    return
  }

  const caret = range.cloneRange()

  insertAtRange(caret, document.createTextNode('\n'))
  selection.removeAllRanges()
  selection.addRange(caret)
  root.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * Клавиши у края, которого браузер не знает (без подсвеченного стрелкой чипа). Каретка в начале
 * строки перед чипом (field-anchors): стрелка влево - в конец прежней строки, Backspace - строки
 * склеиваются, Shift со стрелкой - через невидимую букву опоры. Чип, выделенный нажатием:
 * Backspace и Delete убирают его с пробелом, как ×. true - клавиша их, браузеру она не идёт.
 */
export const edgeKey = (
  root: HTMLElement,
  event: globalThis.KeyboardEvent,
  registry: ChipRegistry,
): boolean => {
  const { key, shiftKey, metaKey, ctrlKey, altKey } = event
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  const anchor = range && root.contains(range.startContainer) ? anchorBefore(range) : null
  const plain = !metaKey && !ctrlKey && !altKey
  const isArrow = key === 'ArrowLeft' || key === 'ArrowRight'
  const picked = plain && !shiftKey ? pickedChip(root, registry.chipOf) : null
  const back = plain && !shiftKey && anchor && key === 'ArrowLeft' ? lineBreakBefore(anchor) : null

  if (plain && shiftKey && isArrow) {
    if (!extendPastAnchor(root, key === 'ArrowLeft' ? 'backward' : 'forward')) return false
  } else if (back) selection?.collapse(back.startContainer, back.startOffset)
  else if (plain && !shiftKey && anchor && key === 'Backspace') joinLines(root, anchor)
  else if (picked && (key === 'Backspace' || key === 'Delete')) {
    placeCaretBeside(picked, 'before')
    removeChip(root, picked, registry)
  } else return false

  event.preventDefault()

  return true
}
