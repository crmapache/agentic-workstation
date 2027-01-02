import { createRequire } from 'node:module'

import type * as Koffi from 'koffi'

import { macFocusedField } from './ax-element'
import {
  CF_STRING_UTF8,
  CORE_FOUNDATION_PATH,
  APPLICATION_SERVICES_PATH,
} from './cg-events.constants'
import { fieldOf } from './key-target'
import type { KeyApp, AxField, KeyPort } from './key-target'

/**
 * Клавиатура мака для секрета (ADR 0173): приложение впереди (NSWorkspace), кто держит Secure
 * Event Input (словарь сессии CoreGraphics, тот же ключ показывает ioreg) и вывод приложения вперёд
 * (NSRunningApplication). objc - через koffi, как буфер в secrets/mac-pasteboard.ts; загрузка на
 * первом вызове. Сигнатуры проверены вызовом из node на этом маке.
 */

type Ref = unknown

type MacKeysNative = {
  front: () => KeyApp | null
  securePid: () => number | null
  activate: (pid: number) => boolean
}

const OBJC_PATH = '/usr/lib/libobjc.A.dylib'
const APPKIT_PATH = '/System/Library/Frameworks/AppKit.framework/AppKit'

/** Ключ словаря сессии: pid процесса, который держит Secure Event Input. */
const SECURE_INPUT_PID = 'kCGSSessionSecureInputPID'

/** kCFNumberSInt32Type: pid - 32 бита. */
const CF_NUMBER_SINT32 = 3

/** NSApplicationActivateAllWindows: приложение вперёд со всеми окнами, как по клику в Dock. */
const ACTIVATE_ALL_WINDOWS = 1

const load = (): MacKeysNative => {
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi
  const objc = koffi.load(OBJC_PATH)
  const cg = koffi.load(APPLICATION_SERVICES_PATH)
  const cf = koffi.load(CORE_FOUNDATION_PATH)

  // NSWorkspace и NSRunningApplication живут в AppKit: без него objc_getClass их не найдёт.
  koffi.load(APPKIT_PATH)

  const getClass = objc.func('void *objc_getClass(const char *name)')
  const selector = objc.func('void *sel_registerName(const char *name)')
  const send = objc.func('void *objc_msgSend(void *self, void *op)')
  const sendInt = objc.func('objc_msgSend', 'int', ['void *', 'void *'])
  const sendText = objc.func('objc_msgSend', 'const char *', ['void *', 'void *'])
  const sendPid = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'int'])
  const sendOptions = objc.func('objc_msgSend', 'bool', ['void *', 'void *', 'unsigned long'])
  const session = cg.func('void *CGSessionCopyCurrentDictionary()')
  const value = cf.func('void *CFDictionaryGetValue(void *dict, void *key)')
  const toNumber = cf.func('bool CFNumberGetValue(void *number, long type, _Out_ int32_t *value)')
  const release = cf.func('void CFRelease(void *ref)')
  const secureKey: Ref = cf.func(
    'void *CFStringCreateWithCString(void *alloc, const char *text, uint32_t encoding)',
  )(null, SECURE_INPUT_PID, CF_STRING_UTF8)

  // Свой пул: объекты autorelease не копятся до конца цикла событий.
  const pooled = <T>(work: () => T): T => {
    const pool: Ref = send(send(getClass('NSAutoreleasePool'), selector('alloc')), selector('init'))

    try {
      return work()
    } finally {
      send(pool, selector('drain'))
    }
  }

  /** Строковое свойство объекта (NSString); nil - пусто. */
  const textOf = (object: Ref, name: string): string => {
    const text: Ref = send(object, selector(name))

    return text ? ((sendText(text, selector('UTF8String')) as string | null) ?? '') : ''
  }

  return {
    front: () =>
      pooled(() => {
        const workspace: Ref = send(getClass('NSWorkspace'), selector('sharedWorkspace'))
        const app: Ref = send(workspace, selector('frontmostApplication'))

        if (!app) return null

        const pid = Number(sendInt(app, selector('processIdentifier')))
        const name = textOf(app, 'localizedName')

        return { pid, id: textOf(app, 'bundleIdentifier') || name, name }
      }),
    securePid: () => {
      const dict: Ref = session()

      if (!dict) return null

      try {
        const ref: Ref = value(dict, secureKey)
        const out = [0]

        return ref && toNumber(ref, CF_NUMBER_SINT32, out) && out[0] ? out[0] : null
      } finally {
        release(dict)
      }
    },
    activate: (pid) =>
      pooled(() => {
        const app: Ref = sendPid(
          getClass('NSRunningApplication'),
          selector('runningApplicationWithProcessIdentifier:'),
          pid,
        )

        return Boolean(
          app && sendOptions(app, selector('activateWithOptions:'), ACTIVATE_ALL_WINDOWS),
        )
      }),
  }
}

let native: MacKeysNative | null = null

const loaded = (): MacKeysNative => (native ??= load())

/** Приложение впереди; вызовы не сработали - null. */
export const macFrontApp = (): KeyApp | null => {
  try {
    return loaded().front()
  } catch (error) {
    console.warn('[computer] приложение впереди не узнать', error)

    return null
  }
}

/** Доступность не ответила - поле «другое»: решит Secure Input, а нет его - человек. */
const axField = (): AxField => {
  try {
    return macFocusedField()
  } catch (error) {
    console.warn('[computer] поле с фокусом не прочиталось', error)

    return 'other'
  }
}

/**
 * Клавиатура мака: приложение впереди, поле с фокусом по доступности, а где она поля не видит -
 * по Secure Event Input этого приложения (fieldOf). Сбой вызовов - приложение не узнать, поле тоже:
 * секрет тогда спрашивает человека и без «в этом чате».
 */
export const macKeys: KeyPort = {
  target: () => {
    try {
      const lib = loaded()
      const app = lib.front()

      return { app, field: fieldOf(axField(), lib.securePid(), app) }
    } catch (error) {
      console.warn('[computer] не узнать, куда идёт клавиатура', error)

      return { app: null, field: 'unknown' }
    }
  },
  activate: (app) => {
    try {
      return loaded().activate(app.pid)
    } catch (error) {
      console.warn('[computer] приложение не вышло вперёд', error)

      return false
    }
  },
}
