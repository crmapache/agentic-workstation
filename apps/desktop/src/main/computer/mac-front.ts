import { createRequire } from 'node:module'

import type * as Koffi from 'koffi'

import { loaded } from './ax-element'
import type { Ref } from './ax-element'
import { CORE_FOUNDATION_PATH, APPLICATION_SERVICES_PATH } from './cg-events.constants'
import type { FrontPort } from './front-window'
import { macKeys, macFrontApp } from './mac-keys'

type AxWindows = {
  perform: (element: Ref, action: Ref) => number
  setMain: (element: Ref) => number
}

let native: AxWindows | null = null

/** Поднять окно и сделать его главным у своего приложения; koffi - на первом вызове. */
const windows = (): AxWindows => {
  if (native) return native

  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi
  const ax = koffi.load(APPLICATION_SERVICES_PATH)
  const set = ax.func(
    'int32_t AXUIElementSetAttributeValue(void *element, void *name, void *value)',
  )
  const yes: Ref = koffi.decode(
    koffi.load(CORE_FOUNDATION_PATH).symbol('kCFBooleanTrue', 'void *'),
    'void *',
  )

  native = {
    perform: ax.func('int32_t AXUIElementPerformAction(void *element, void *action)'),
    setMain: (element) => Number(set(element, loaded().key('AXMain'), yes)),
  }

  return native
}

/** Окно с фокусом у приложения: у одного приложения их много, и вернуть надо именно его. */
const focusedWindow = (pid: number): Ref => {
  const lib = loaded()
  const app = lib.application(pid)
  const found: Ref[] = [null]

  try {
    lib.attribute(app, lib.key('AXFocusedWindow'), found)

    return found[0] ?? null
  } finally {
    lib.release(app)
  }
}

/**
 * Окно впереди на маке (ADR 0322): приложение - NSWorkspace, само окно - доступностью. Окна не
 * узнать - вернётся приложение с тем окном, что было у него последним.
 */
export const macFront: FrontPort = () => {
  const app = macFrontApp()

  if (!app) return null
  if (app.pid === process.pid) {
    return { isOwn: true, bringBack: () => false, release: () => undefined }
  }

  let window: Ref = focusedWindow(app.pid)

  return {
    isOwn: false,
    bringBack: () => {
      if (window) {
        windows().setMain(window)
        windows().perform(window, loaded().key('AXRaise'))
      }

      return macKeys.activate(app)
    },
    release: () => {
      if (window) loaded().release(window)

      window = null
    },
  }
}
