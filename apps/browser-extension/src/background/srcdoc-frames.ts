/**
 * Кадры about:srcdoc с хвостом адреса (ADR 0170). Chrome пускает отладчик расширения во вкладку,
 * только если ему разрешён каждый её кадр, и сверяет это на каждой команде, а не только при
 * подключении. about:blank он пускает с любым хвостом, а about:srcdoc - только ровно таким: кадр,
 * который дописал себе #… (YouTrack рисует так описание задачи: about:srcdoc#locale=en&editable=false),
 * закрывал отладчику всю вкладку, и вместе с ним - снимок, картинку, клики и выражения в главном
 * документе. Документ такого кадра - документ самой страницы (тот же источник), расширение и так
 * читает его скриптом. Поэтому, когда Chrome отказал из-за такого кадра, хвост снимается заменой
 * адреса без перехода (history.replaceState: ни загрузки, ни hashchange), а когда отладчик уходит из
 * вкладки, возвращается, если кадр за это время не поменял адрес сам.
 */

/** Отказ Chrome из-за адреса, к которому расширению нельзя: в кавычках - сам адрес. */
const CANNOT_ACCESS_URL = /Cannot access contents of url "([^"]*)"/

/** Отказы Chrome, где адреса нет, а есть его схема. */
const CANNOT_ACCESS_SCHEME: [RegExp, string][] = [
  [/Cannot access a chrome:\/\/ URL/, 'chrome://'],
  [/Cannot access a chrome-extension:\/\/ URL of different extension/, 'chrome-extension://'],
]

/** Адрес из отказа Chrome «Cannot access contents of url …»; другой отказ - null. */
export const blockedUrlOf = (message: string): string | null =>
  CANNOT_ACCESS_URL.exec(message)?.[1] ?? null

/** Отказ Chrome из-за адреса страницы или кадра, а не обычная ошибка команды. */
export const isAccessRefusal = (message: string): boolean =>
  CANNOT_ACCESS_URL.test(message) || CANNOT_ACCESS_SCHEME.some(([pattern]) => pattern.test(message))

/** about:srcdoc с хвостом - ?… или #…: такой Chrome не пускает. */
export const isSrcdocWithTail = (url: string): boolean => /^about:srcdoc[?#]/.test(url)

/**
 * Чем закрыта вкладка, если закрыта она кадром, а не своей страницей: адрес кадра или его схема.
 * Отказ про саму страницу (chrome://, магазин расширений, file: без доступа) - null.
 */
export const blockingFrameOf = (message: string, tabUrl: string): string | null => {
  const url = blockedUrlOf(message)

  if (url !== null) return url === tabUrl ? null : url

  for (const [pattern, scheme] of CANNOT_ACCESS_SCHEME) {
    if (pattern.test(message)) return tabUrl.startsWith(scheme) ? null : scheme
  }

  return null
}

/**
 * В кадре, в мире скриптов расширения (страница его не видит): снять хвост и запомнить его там же.
 * Ответ - снят ли. Функции уходят в кадр текстом: только своё и глобальное кадра.
 */
const stripTail = (): boolean => {
  const store = globalThis as { agenticWorkstationSrcdocTail?: string }

  if (location.protocol !== 'about:' || location.pathname !== 'srcdoc') return false

  if (location.href === 'about:srcdoc') return false

  try {
    const tail = location.href.slice('about:srcdoc'.length)

    history.replaceState(history.state, '', 'about:srcdoc')
    store.agenticWorkstationSrcdocTail = tail

    return true
  } catch {
    // Страница отменила переход (navigate.preventDefault) - Chrome так и откажет, ответ - его.
    return false
  }
}

/** В кадре: вернуть снятый хвост, если адрес всё ещё тот, что поставило расширение. */
const restoreTail = (): void => {
  const store = globalThis as { agenticWorkstationSrcdocTail?: string }
  const tail = store.agenticWorkstationSrcdocTail

  if (tail === undefined) return

  delete store.agenticWorkstationSrcdocTail

  if (location.href !== 'about:srcdoc') return

  try {
    history.replaceState(history.state, '', `about:srcdoc${tail}`)
  } catch {
    // Кадр не принял адрес обратно - он остаётся без хвоста, как во время работы агента.
  }
}

/**
 * Во все кадры вкладки сразу, не дожидаясь их загрузки: ожидание повисает на кадре about:blank,
 * который так и не дозагрузился.
 */
const inAllFrames = <T>(tabId: number, func: () => T) =>
  chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    injectImmediately: true,
    func,
  })

/** Снять хвосты у кадров about:srcdoc вкладки; ответ - снят ли хоть один. */
export const stripSrcdocTails = async (tabId: number): Promise<boolean> => {
  const results = await inAllFrames(tabId, stripTail).catch(() => [])

  return results.some((frame) => frame.result === true)
}

/** Вернуть снятые хвосты. Вкладку закрыли, страница ушла - возвращать некуда, это не ошибка. */
export const restoreSrcdocTails = async (tabId: number): Promise<void> => {
  await inAllFrames(tabId, restoreTail).catch(() => undefined)
}
