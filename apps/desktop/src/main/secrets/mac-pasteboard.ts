import { createRequire } from 'node:module'

import type * as Koffi from 'koffi'

/**
 * Текст в буфер мака с пометкой org.nspasteboard.ConcealedType (nspasteboard.org): менеджеры
 * буфера (Raycast, Paste, Alfred) и Universal Clipboard такой текст в историю не берут. Electron
 * пишет только свои форматы и каждой записью стирает прежние, поэтому - NSPasteboard напрямую через
 * koffi, как CoreGraphics в cg-events.ts; загрузка на первом вызове. Сигнатуры objc_msgSend
 * проверены вызовом из node на этом маке: тип пометки виден в NSPasteboard.general.types.
 */

type Ref = unknown

type Pasteboard = { write: (text: string) => boolean }

const OBJC_PATH = '/usr/lib/libobjc.A.dylib'
const APPKIT_PATH = '/System/Library/Frameworks/AppKit.framework/AppKit'

const load = (): Pasteboard => {
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi
  const objc = koffi.load(OBJC_PATH)

  // NSPasteboard живёт в AppKit: без загрузки фреймворка objc_getClass его не найдёт.
  koffi.load(APPKIT_PATH)

  const getClass = objc.func('void *objc_getClass(const char *name)')
  const selector = objc.func('void *sel_registerName(const char *name)')
  const send = objc.func('void *objc_msgSend(void *self, void *op)')
  const sendText = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'const char *'])
  const sendPair = objc.func('objc_msgSend', 'bool', ['void *', 'void *', 'void *', 'void *'])
  const nsString = (text: string): Ref =>
    sendText(getClass('NSString'), selector('stringWithUTF8String:'), text)

  return {
    write: (text) => {
      // Свой пул: строки autorelease не копятся до конца цикла событий.
      const pool: Ref = send(
        send(getClass('NSAutoreleasePool'), selector('alloc')),
        selector('init'),
      )

      try {
        const board: Ref = send(getClass('NSPasteboard'), selector('generalPasteboard'))

        send(board, selector('clearContents'))

        const setString: Ref = selector('setString:forType:')
        const wrote: unknown = sendPair(
          board,
          setString,
          nsString(text),
          nsString('public.utf8-plain-text'),
        )

        sendPair(board, setString, nsString(''), nsString('org.nspasteboard.ConcealedType'))

        return Boolean(wrote)
      } finally {
        send(pool, selector('drain'))
      }
    },
  }
}

let pasteboard: Pasteboard | null = null

/** Записать скрытый текст; не вышло - false (тогда пишет Electron без пометки). */
export const writeConcealed = (text: string): boolean => {
  try {
    pasteboard ??= load()

    return pasteboard.write(text)
  } catch (error) {
    console.warn('[secrets] скрытая запись в буфер не удалась', error)

    return false
  }
}
