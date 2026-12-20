import { paneIndex, collectTexts } from './screen-text'
import type { FieldKind, FocusedText } from './screen-text'
import type { UiaPort, UiaElementRef } from './uia-element'

/**
 * Текст на экране Windows для отправки сообщения людям (ADR 0240) - UI Automation, тот же
 * контракт, что ax-text.ts. Здесь - обход без системы, каждый объект COM освобождается; вызовы
 * системы - uia-native.ts. Живого Windows для проверки нет: любой сбой - «не прочесть», и
 * отправка на экране не идёт.
 */

/** Документ (богатый редактор) - многострочное поле, Edit - однострочное, остальное - не поле. */
const KIND_BY_TYPE: Readonly<Record<number, FieldKind>> = { 50030: 'area', 50004: 'line' }

/** Выше поля не идём дальше этого: окно - в паре десятков шагов. */
const MAX_PARENTS = 40

/** Поле с фокусом клавиатуры: вид, текст и приложение. Не узнать - null. */
export const uiaFocusedText = (port: UiaPort): FocusedText | null => {
  const element = port.focused?.() ?? null

  if (!element) return null

  try {
    const kind = KIND_BY_TYPE[element.controlType()] ?? 'other'
    const text = kind === 'other' ? null : (element.value?.() ?? null)

    return { kind, text, app: port.appName(element.processId()) }
  } finally {
    element.release()
  }
}

/** Дети узла по очереди: следующий берётся до того, как предыдущий освобождён. */
const eachChild = (node: UiaElementRef, visit: (child: UiaElementRef) => boolean): void => {
  let child = node.firstChild?.() ?? null

  while (child) {
    const goOn = visit(child)
    const next = goOn ? (child.nextSibling?.() ?? null) : null

    child.release()
    child = next
  }
}

/**
 * Переписка вокруг поля с фокусом строками: предок поля выше PANE_SHARE высоты окна, без самого
 * поля и соседних колонок. Цепочка предков кончается рабочим столом: окно - предпоследнее звено.
 */
export const uiaConversation = (port: UiaPort): string[] | null => {
  const focused = port.focused?.() ?? null

  if (!focused) return null

  const owned: UiaElementRef[] = [focused]

  try {
    const chain: UiaElementRef[] = []

    for (let element = focused, depth = 0; depth < MAX_PARENTS; depth += 1) {
      const parent = element.parent()

      if (!parent) break

      owned.push(parent)
      chain.push(parent)
      element = parent
    }

    const inWindow = chain.slice(0, Math.max(1, chain.length - 1))
    const windowHeight = inWindow.at(-1)?.box?.()?.height ?? 0
    const pane =
      inWindow[
        paneIndex(
          inWindow.map((node) => node.box?.()?.height ?? null),
          windowHeight,
        )
      ]

    if (!pane) return null

    const field = focused.box?.() ?? null
    const column = field && windowHeight > 0 ? { field, windowHeight } : null

    return collectTexts(
      pane,
      {
        texts: (node) => [node.name()],
        isSkipped: (node) => port.same?.(node, focused) ?? false,
        forEachChild: eachChild,
        boxOf: (node) => node.box?.() ?? null,
      },
      column,
    ).lines
  } finally {
    for (const element of owned) element.release()
  }
}
