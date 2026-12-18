import { appOf, loaded, textOf } from './ax-element'
import type { Ref, AxNative } from './ax-element'
import { paneIndex, collectTexts } from './screen-text'
import type { FieldKind, FocusedText } from './screen-text'

/**
 * Текст на экране мака для отправки сообщения людям (ADR 0240) - через доступность macOS, как
 * ax-element.ts: синхронно в главном потоке, каждый полученный объект освобождается. Атрибуты
 * доступности чужим приложениям не ставим: приложение, которое о себе не рассказывает (Electron без
 * включённой доступности), отправить на экране не даст - это отказ, а не отправка вслепую.
 */

const AX_SUCCESS = 0
const AX_SIZE = 2

/** Выше поля не идём дальше этого: окно - в паре десятков шагов. */
const MAX_PARENTS = 40

/** Списки, у которых есть видимые дети: строки за краем прокрутки обходить незачем. */
const LISTS = new Set(['AXList', 'AXTable', 'AXOutline', 'AXBrowser'])

/** Поля, чьё значение - набранный текст. */
const VALUE_ROLES = new Set(['AXTextArea', 'AXTextField', 'AXComboBox', 'AXSearchField'])

/** Атрибут-объект элемента (освобождает тот, кто взял). */
const copy = (lib: AxNative, element: Ref, name: string): Ref => {
  const value: Ref[] = [null]

  return lib.attribute(element, lib.key(name), value) === AX_SUCCESS ? value[0] : null
}

/** Вид поля по роли macOS: многострочное, однострочное, пароль или не поле. */
export const macFieldKind = (role: string, subrole: string): FieldKind => {
  if (subrole === 'AXSecureTextField') return 'secure'
  if (role === 'AXTextArea') return 'area'

  return VALUE_ROLES.has(role) ? 'line' : 'other'
}

/** Высота элемента в точках; не узнать - null. */
const heightOf = (lib: AxNative, element: Ref): number | null => {
  const size = copy(lib, element, 'AXSize')

  if (!size) return null

  try {
    const extent = new Float64Array(2)

    return lib.axValue(size, AX_SIZE, extent) ? (extent[1] ?? null) : null
  } finally {
    lib.release(size)
  }
}

/** Текст поля: значение; атрибута нет - null (приложение текст не отдаёт). */
const valueOf = (lib: AxNative, element: Ref): string | null => {
  const value = copy(lib, element, 'AXValue')

  if (!value) return null

  try {
    return lib.text(value)
  } finally {
    lib.release(value)
  }
}

/** Поле с фокусом системы: вид, текст и приложение. Фокуса не узнать - null. */
export const macFocusedText = (): FocusedText | null => {
  const lib = loaded()
  const focused = copy(lib, lib.systemWide, 'AXFocusedUIElement')

  if (!focused) return null

  try {
    const kind = macFieldKind(textOf(lib, focused, 'AXRole'), textOf(lib, focused, 'AXSubrole'))
    const text = kind === 'area' || kind === 'line' ? valueOf(lib, focused) : null

    return { kind, text, app: appOf(lib, focused) }
  } finally {
    lib.release(focused)
  }
}

type Node = { ref: Ref; role: string }

const nodeOf = (lib: AxNative, ref: Ref): Node => ({ ref, role: textOf(lib, ref, 'AXRole') })

/** Тексты узла: у текста и полей - значение, у остального - заголовок и описание. */
const textsOf = (lib: AxNative, node: Node): string[] =>
  node.role === 'AXStaticText' || VALUE_ROLES.has(node.role)
    ? [textOf(lib, node.ref, 'AXValue')]
    : [textOf(lib, node.ref, 'AXTitle'), textOf(lib, node.ref, 'AXDescription')]

/** Дети узла по очереди; массив держится, пока их обходят, и освобождается после. */
const eachChild = (lib: AxNative, node: Node, visit: (child: Node) => boolean): void => {
  const kids =
    (LISTS.has(node.role) ? copy(lib, node.ref, 'AXVisibleChildren') : null) ??
    copy(lib, node.ref, 'AXChildren')

  if (!kids) return

  try {
    for (let index = 0; index < lib.count(kids); index += 1) {
      if (!visit(nodeOf(lib, lib.item(kids, index)))) break
    }
  } finally {
    lib.release(kids)
  }
}

/**
 * Переписка вокруг поля с фокусом строками: предок поля, который занимает больше PANE_SHARE
 * высоты окна (колонка чата, письмо целиком), без самого поля. Список чатов сбоку туда не
 * входит. Фокуса или предков нет - null.
 */
export const macConversation = (): string[] | null => {
  const lib = loaded()
  const focused = copy(lib, lib.systemWide, 'AXFocusedUIElement')

  if (!focused) return null

  const owned: Ref[] = [focused]

  try {
    const window = copy(lib, focused, 'AXWindow')

    if (window) owned.push(window)

    const chain: Ref[] = []

    for (let element = focused, depth = 0; depth < MAX_PARENTS; depth += 1) {
      const parent = copy(lib, element, 'AXParent')

      if (!parent) break

      owned.push(parent)

      if (textOf(lib, parent, 'AXRole') === 'AXApplication') break

      chain.push(parent)
      element = parent

      if (window && lib.equal(parent, window)) break
    }

    const windowHeight = window ? (heightOf(lib, window) ?? 0) : 0
    const pane =
      chain[
        paneIndex(
          chain.map((ref) => heightOf(lib, ref)),
          windowHeight,
        )
      ]

    if (!pane) return null

    return collectTexts(nodeOf(lib, pane), {
      texts: (node) => textsOf(lib, node),
      isSkipped: (node) => lib.equal(node.ref, focused),
      forEachChild: (node, visit) => eachChild(lib, node, visit),
    }).lines
  } finally {
    for (const ref of owned) lib.release(ref)
  }
}
