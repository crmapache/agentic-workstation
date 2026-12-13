import { createRequire } from 'node:module'

import type * as Koffi from 'koffi'

/**
 * Корзина мака с ответом, куда легло убранное: Electron (shell.trashItem) ответ системы
 * выбрасывает, а без него отмена удаления не знает, что возвращать, - список ~/.Trash без
 * «Полного доступа к диску» macOS не даёт. Зовём NSFileManager
 * trashItemAtURL:resultingItemURL:error: через koffi, как NSPasteboard в secrets/mac-pasteboard.ts;
 * загрузка на первом вызове. Сигнатуры проверены вызовом из node на этом маке.
 */

type Ref = unknown

type MacTrash = { trash: (absolute: string) => string }

const OBJC_PATH = '/usr/lib/libobjc.A.dylib'
const FOUNDATION_PATH = '/System/Library/Frameworks/Foundation.framework/Foundation'

const load = (): MacTrash => {
  const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi
  const objc = koffi.load(OBJC_PATH)

  // NSFileManager и NSURL живут в Foundation: без загрузки objc_getClass их не найдёт.
  koffi.load(FOUNDATION_PATH)

  const getClass = objc.func('void *objc_getClass(const char *name)')
  const selector = objc.func('void *sel_registerName(const char *name)')
  const send = objc.func('void *objc_msgSend(void *self, void *op)')
  const sendText = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'const char *'])
  const sendObject = objc.func('objc_msgSend', 'void *', ['void *', 'void *', 'void *'])
  const utf8 = objc.func('objc_msgSend', 'const char *', ['void *', 'void *'])
  const out = koffi.out(koffi.pointer('void *'))
  const trashItem = objc.func('objc_msgSend', 'bool', ['void *', 'void *', 'void *', out, out])

  return {
    trash: (absolute) => {
      // Свой пул: объекты autorelease не копятся до конца цикла событий.
      const pool: Ref = send(
        send(getClass('NSAutoreleasePool'), selector('alloc')),
        selector('init'),
      )

      try {
        const path: Ref = sendText(
          getClass('NSString'),
          selector('stringWithUTF8String:'),
          absolute,
        )
        const url: Ref = sendObject(getClass('NSURL'), selector('fileURLWithPath:'), path)
        const manager: Ref = send(getClass('NSFileManager'), selector('defaultManager'))
        const resulting: Ref[] = [null]
        const error: Ref[] = [null]
        const done: unknown = trashItem(
          manager,
          selector('trashItemAtURL:resultingItemURL:error:'),
          url,
          resulting,
          error,
        )

        if (!done) throw new Error('NSFileManager не убрал в корзину')

        const place = resulting[0]
          ? (utf8(send(resulting[0], selector('path')), selector('UTF8String')) as string | null)
          : null

        if (!place) throw new Error('NSFileManager не сказал, куда убрал')

        return place
      } finally {
        send(pool, selector('drain'))
      }
    },
  }
}

let native: MacTrash | null = null

/**
 * В корзину мака; ответ - где теперь лежит убранное. Не вышло через NSFileManager - исключение,
 * и зовущий убирает обычным shell.trashItem, уже без места для отмены.
 */
export const macTrash = (absolute: string): string => {
  native ??= load()

  return native.trash(absolute)
}
