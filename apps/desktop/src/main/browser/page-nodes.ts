import { BrowserError } from './browser-error'
import { targetOf, processRootOf } from './frame-refs'
import type { ElementRef, SnapshotFrame } from './frame-refs'
import type { Box } from './human-motion'
import type { Page } from './page'
import { documentsOf } from './page-documents'
import { frameOffset, revealFrame } from './page-frames'

/**
 * Элементы снимка во вкладке (ADR 0040): команды CDP над узлом, функция страницы на элементе,
 * точка элемента в окне страницы. Узел живёт в документе своего фрейма - команды идут в сессию
 * этого фрейма (у фрейма другого процесса она своя), а точка для мыши - в координатах страницы.
 */

export type Point = { x: number; y: number }

/**
 * Точка в CSS-пикселях окна страницы; shown - она же пикселями картинки, как её назвала модель
 * (page-point.ts): ими говорит с ней отказ.
 */
export type PagePoint = Point & { shown?: Point }

/** Куда нажать: элемент по ссылке снимка или точка окна страницы. */
export type Target = { ref: string } | PagePoint

type CallResult = {
  result?: { value?: unknown }
  exceptionDetails?: { text?: string; exception?: { description?: string } }
}

/** Текст исключения страницы: модель увидит, что сломалось в её выражении. */
export const exceptionText = (details: NonNullable<CallResult['exceptionDetails']>): string =>
  details.exception?.description ?? details.text ?? 'The page threw an exception.'

const goneError = (ref: string) =>
  new BrowserError('bad-request', `Element ${ref} is gone from the page. Take a new snapshot.`)

/**
 * Отказ «узла нет»: страница перестроилась, элемент снимка удалён, или фрейм другого процесса,
 * где он стоял, ушёл вместе с документом.
 */
const isNoNode = (error: unknown): boolean =>
  error instanceof BrowserError &&
  (error.code === 'no-frame' ||
    (error.code === 'cdp' &&
      /no node|node with given id|backend ?id|could not find node/i.test(error.message)))

/**
 * Тот ли ещё документ во фрейме другого процесса. Форма оплаты уходит на страницу банка в том же
 * iframe, а о переходах внутри таких фреймов расширение не сообщает: узел с тем же номером в новом
 * процессе - чужая кнопка. Главный документ сверяет RefBook. Раз на вызов инструмента.
 */
const checkFrame = async (page: Page, { frame }: ElementRef, ref: string): Promise<void> => {
  const root = processRootOf(frame)

  if (!root?.document || page.sameFrames.has(root.id)) return

  const [now] = (await documentsOf(page, targetOf(root))).values()

  if (now !== undefined && now !== root.document) throw goneError(ref)

  page.sameFrames.add(root.id)
}

/**
 * Команда CDP над узлом - в сессии его фрейма. Узла больше нет - модели понятное «элемент ref
 * пропал, возьми новый снимок», а не текст протокола.
 */
const elementCdp = async <T>(
  page: Page,
  element: ElementRef,
  ref: string,
  method: string,
  params: Record<string, unknown> = {},
): Promise<T> => {
  const { node, frame } = element

  await checkFrame(page, element, ref)

  try {
    return await page.cdp<T>(method, { ...params, backendNodeId: node }, { frame: targetOf(frame) })
  } catch (error) {
    if (isNoNode(error)) throw goneError(ref)

    throw error
  }
}

/** Команда CDP над узлом снимка - в сессии его фрейма. */
export const nodeCdp = <T = Record<string, unknown>>(
  page: Page,
  ref: string,
  method: string,
  params: Record<string, unknown> = {},
): Promise<T> => elementCdp<T>(page, page.elementOf(ref), ref, method, params)

/** Ответ обёртки callOn: элемент выпал из документа - знак, а не значение. */
type Wrapped = { gone: true } | { gone: false; value: unknown }

/**
 * Вызвать функцию страницы на элементе (this) и вернуть значение. Элемент, выпавший из
 * документа (isConnected), - тоже «пропал»: узел ещё жив в памяти страницы, и функция молча
 * отработала бы на невидимом обрывке старой разметки. Функция исполняется в документе фрейма
 * элемента - там, где он стоит. element - узел снимка или iframe на пути к нему; ref - чья
 * ссылка пропадёт в отказе.
 */
export const callOnElement = async <T>(
  page: Page,
  element: ElementRef,
  ref: string,
  functionDeclaration: string,
  args: unknown[] = [],
): Promise<T> => {
  const resolved = await elementCdp<{ object: { objectId?: string } }>(
    page,
    element,
    ref,
    'DOM.resolveNode',
  ).catch((error: unknown) => {
    if (error instanceof BrowserError && error.code !== 'cdp') throw error

    return null
  })
  const objectId = resolved?.object.objectId

  if (!objectId) throw goneError(ref)

  const call = await page
    .cdp<CallResult>(
      'Runtime.callFunctionOn',
      {
        objectId,
        functionDeclaration: `async function (...args) {
      if (!this.isConnected) return { gone: true }
      return { gone: false, value: await (${functionDeclaration}).apply(this, args) }
    }`,
        arguments: args.map((value) => ({ value })),
        returnByValue: true,
        awaitPromise: true,
        userGesture: true,
      },
      { frame: targetOf(element.frame) },
    )
    .catch((error: unknown) => {
      if (isNoNode(error)) throw goneError(ref)

      throw error
    })

  if (call.exceptionDetails) throw new BrowserError('cdp', exceptionText(call.exceptionDetails))

  const wrapped = call.result?.value as Wrapped | undefined

  if (!wrapped || wrapped.gone) throw goneError(ref)

  return wrapped.value as T
}

/** Функция страницы на элементе снимка по ссылке. */
export const callOn = <T>(
  page: Page,
  ref: string,
  functionDeclaration: string,
  args: unknown[] = [],
): Promise<T> => callOnElement<T>(page, page.elementOf(ref), ref, functionDeclaration, args)

/** Значение страницы глазами CDP: простое - в value, у объекта - objectId, хендл на него. */
export type RemoteObject = {
  type?: string
  value?: unknown
  description?: string
  objectId?: string
}

/**
 * Функция страницы на её объекте по хендлу (this); промис дожидается. byValue - ответ значением,
 * иначе хендлом в группе group: вызвавший отпускает её сам.
 */
export const callOnHandle = async (
  page: Page,
  frame: SnapshotFrame,
  objectId: string,
  functionDeclaration: string,
  { byValue = false, group }: { byValue?: boolean; group?: string } = {},
): Promise<RemoteObject> => {
  const { result, exceptionDetails } = await page.cdp<{
    result?: RemoteObject
    exceptionDetails?: CallResult['exceptionDetails']
  }>(
    'Runtime.callFunctionOn',
    {
      objectId,
      functionDeclaration,
      returnByValue: byValue,
      awaitPromise: true,
      userGesture: true,
      ...(group ? { objectGroup: group } : {}),
    },
    { frame: targetOf(frame) },
  )

  if (exceptionDetails) throw new BrowserError('cdp', exceptionText(exceptionDetails))

  return result ?? {}
}

/**
 * Элемент - в видимую часть: сначала iframe фреймов другого процесса на пути к нему (прокрутка
 * внутри такого фрейма доходит до страницы не сразу), потом сам элемент в его документе.
 */
export const revealElement = async (page: Page, ref: string): Promise<void> => {
  await revealFrame(page, page.elementOf(ref).frame)
  await nodeCdp(page, ref, 'DOM.scrollIntoViewIfNeeded')
}

const quadArea = (quad: number[]): number => {
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = quad

  return Math.abs((x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1))
}

/**
 * Где элемент в окне страницы: коробка его первого видимого куска. Прокрутка к нему - до этого
 * (page-reveal.ts). Элемент во фрейме другого процесса: коробка - в координатах его окна плюс
 * место фрейма на странице.
 */
export const boxOf = async (page: Page, ref: string): Promise<Box> => {
  const { frame } = page.elementOf(ref)
  const { quads } = await nodeCdp<{ quads: number[][] }>(page, ref, 'DOM.getContentQuads').catch(
    (error: unknown) => {
      if (error instanceof BrowserError && error.code === 'bad-request') throw error

      return { quads: [] as number[][] }
    },
  )
  const quad = quads.find((item) => quadArea(item) > 1)

  if (!quad) {
    throw new BrowserError('bad-request', `Element ${ref} is not visible on the page.`)
  }

  const offset = await frameOffset(page, frame).catch((error: unknown) => {
    if (isNoNode(error)) throw goneError(ref)

    throw error
  })
  const xs = [quad[0], quad[2], quad[4], quad[6]].map(Number)
  const ys = [quad[1], quad[3], quad[5], quad[7]].map(Number)
  const left = Math.min(...xs)
  const top = Math.min(...ys)

  return {
    x: offset.x + left,
    y: offset.y + top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  }
}
