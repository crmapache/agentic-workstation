import { loaded, textOf } from './ax-element'
import type { Ref, AxNative } from './ax-element'
import { macWindows } from './cg-scene'
import type { Point } from './computer.types'
import type { FilePanel } from './file-panel'
import { ownersAt } from './screen-scene'

/**
 * Окно выбора файла на маке - через доступность, как ax-element.ts: синхронно в главном потоке,
 * каждый полученный объект освобождается. macOS помечает его окно или лист «open-panel», а окно
 * сохранения - «save-panel» (проверено на macOS 27): от языка системы пометка не зависит.
 */

const AX_SUCCESS = 0

const OPEN_PANEL = 'open-panel'

/** Лист висит на окне, а окно выбора бывает и отдельным: глубже искать нечего. */
const SHEET = 'AXSheet'

const copy = (lib: AxNative, element: Ref, name: string): Ref => {
  const value: Ref[] = [null]

  return lib.attribute(element, lib.key(name), value) === AX_SUCCESS ? value[0] : null
}

/** Есть ли среди элементов списка (атрибута name) такой, для которого test - да. */
const someOf = (
  lib: AxNative,
  element: Ref,
  name: string,
  test: (child: Ref) => boolean,
): boolean => {
  const list = copy(lib, element, name)

  if (!list) return false

  try {
    for (let index = 0; index < lib.count(list); index += 1) {
      if (test(lib.item(list, index))) return true
    }

    return false
  } finally {
    lib.release(list)
  }
}

const isOpenPanel = (lib: AxNative, window: Ref): boolean =>
  textOf(lib, window, 'AXIdentifier') === OPEN_PANEL

/** Открыто ли у приложения окно выбора файла - своим окном или листом на окне. */
const panelOf = (lib: AxNative, pid: number): boolean => {
  const application = lib.application(pid)

  try {
    return someOf(
      lib,
      application,
      'AXWindows',
      (window) =>
        isOpenPanel(lib, window) ||
        someOf(
          lib,
          window,
          'AXChildren',
          (child) => textOf(lib, child, 'AXRole') === SHEET && isOpenPanel(lib, child),
        ),
    )
  } finally {
    lib.release(application)
  }
}

const isPanelAt = (point: Point | null): boolean => {
  const lib = loaded()

  return ownersAt(macWindows(), process.pid, point).some((pid) => panelOf(lib, pid))
}

/**
 * Чьё это место, говорит список окон, а не фокус доступности: тот вне цикла событий и у части
 * приложений не отвечает, и замок молча открылся бы.
 */
export const macFilePanel: FilePanel = {
  hasFocus: () => isPanelAt(null),
  isAt: (point) => isPanelAt(point),
}
