import type { PermissionMode, ModeAvailability } from '@shared/conversation'
import { isModeOff } from '@shared/conversation'

/**
 * Круг Shift+Tab терминального Claude Code (как в ACC) с «только чтением» Codex после «Авто», как
 * в его меню; провайдер берёт из круга свои режимы.
 */
const MODE_CYCLE: readonly PermissionMode[] = [
  'default',
  'acceptEdits',
  'readOnly',
  'plan',
  'bypassPermissions',
  'auto',
]

/**
 * Следующий режим по Shift+Tab: спрашивать → принимать правки → (только чтение) → план → без
 * вопросов → авто → спрашивать. Режим, которого у провайдера нет или который недоступен,
 * пропускается.
 */
export const nextMode = (
  mode: PermissionMode,
  available: ModeAvailability,
  modes: readonly PermissionMode[],
): PermissionMode => {
  const from = MODE_CYCLE.indexOf(mode)
  const after = [...MODE_CYCLE.slice(from + 1), ...MODE_CYCLE.slice(0, from + 1)]

  return (
    after.find((item) => modes.includes(item) && !isModeOff(item, available)) ?? modes[0] ?? mode
  )
}

/**
 * Куда легла бы нажатая цифра или Enter: в поле ввода ответа, в чужое поле или в поле
 * сообщения с черновиком - тогда клавиша их, а не карточки над полем.
 */
export const typedInto = (target: EventTarget | null, composerEmpty: boolean): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return true
  // Поле с чипами, которое всегда поле (свой ответ на вопрос), а не поле сообщения.
  if (target.closest('[data-typed-field]')) return true

  return target.isContentEditable && !composerEmpty
}

/** Клавиша пришла из диалога или всплывающей панели: Esc там закрывает их, а не ход. */
export const fromOverlay = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('dialog, [popover]') !== null

/** Корень панели провайдера (AgentPanelView): вкладки, разговор, боковое меню. */
const AGENT_PANEL = '[data-agent-panel]'

/** Полоса вкладок разговоров: фокус на ней после нажатия по открытой вкладке или её кнопкам. */
const TAB_STRIP = '[data-tab-strip]'

/**
 * Цифра карточки над полем, нажатая мимо самой панели разговора: фокуса нет нигде (кнопку
 * карточки убрал ответ на неё, нажали в пустое место окна) или он на полосе вкладок той же
 * панели. Там цифре делать нечего, а карточка на виду - как в терминале, где поле в фокусе
 * всегда. Поля, всплывающие слои и другие зоны окна (дерево, редактор, терминал) цифру
 * оставляют себе: там она может быть набором.
 */
export const strayDigit = (event: KeyboardEvent, pane: HTMLElement): boolean => {
  if (!/^[1-9]$/.test(event.key) || event.metaKey || event.ctrlKey || event.altKey) return false

  const { target } = event

  if (target === document.body || target === document.documentElement) return true
  if (!(target instanceof Element) || pane.contains(target) || typedInto(target, false)) {
    return false
  }

  return pane.closest(AGENT_PANEL)?.contains(target) === true && target.closest(TAB_STRIP) !== null
}

/**
 * Карточку над полем закрывает модальное окно (диалог, поиск по разговорам) или боковое меню
 * панели: мышь до неё не дотянется, значит, и цифра мимо панели - тоже.
 */
export const cardCovered = (menuOpen: boolean): boolean =>
  menuOpen || document.querySelector('dialog:modal, [role="dialog"][aria-modal="true"]') !== null
