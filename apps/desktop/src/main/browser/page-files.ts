import { BrowserError } from './browser-error'
import type { Page } from './page'
import { click } from './page-click'
import { callOn, nodeCdp } from './page-nodes'
import { moveTo } from './page-pointer'
import { aimOf } from './page-reveal'

/**
 * Файлы на странице: поле выбора файла, кнопка загрузки и место для перетаскивания. В проекте с
 * замком (ADR 0302) окно выбора файла Chrome не открывает вовсе - страница получает файл отсюда, и
 * подсунуть ей другой нечем.
 */

/** Окно выбора файла, которое страница попросила, а Chrome придержал. */
export type FileChooser = {
  /** Поле, куда просят файл; страница просила без поля (showOpenFilePicker) - null. */
  node: number | null
  frame: string | undefined
  isMultiple: boolean
  at: number
}

/** Просьба страницы жива столько: потом модель, скорее всего, уже о другом. */
const CHOOSER_MS = 5 * 60_000

/** Сколько ждать просьбы после нажатия и как часто смотреть. */
const CHOOSER_WAIT_MS = 3_000
const CHOOSER_POLL_MS = 50

const IS_FILE_INPUT = `function () {
  return this instanceof HTMLInputElement && this.type === 'file'
}`

/** Событие Chrome - в просьбу страницы; не то, что ждали, - null. */
export const chooserOf = (
  params: unknown,
  frame: string | undefined,
  at: number,
): FileChooser | null => {
  if (typeof params !== 'object' || params === null) return null

  const { mode, backendNodeId } = params as { mode?: unknown; backendNodeId?: unknown }

  return {
    node: typeof backendNodeId === 'number' && backendNodeId > 0 ? backendNodeId : null,
    frame,
    isMultiple: mode === 'selectMultiple',
    at,
  }
}

/** Замок сняли, а отладчик ещё подключён: окно выбора файла снова открывается. */
export const freeFileChooser = async (page: Page): Promise<void> => {
  const frames = await page.frameTargets()

  page.tab.holdsChooser = false
  page.tab.chooser = undefined

  await Promise.all(
    [undefined, ...frames.map(({ frameId }) => frameId)].map((frame) =>
      page
        .cdp('Page.setInterceptFileChooserDialog', { enabled: false }, { frame })
        .catch(() => undefined),
    ),
  )
}

/**
 * Придержать окно выбора файла во вкладке и во всех её фреймах. Фреймы других процессов - на каждом
 * вызове: их сессии меняются с переходами, а Chrome держит просьбу по сессии. Главная - раз на
 * подключение отладчика (HeldTab.holdsChooser). Не вышло на главной - отказ: иначе окно открылось бы.
 */
export const holdFileChooser = async (page: Page): Promise<void> => {
  const hold = async (frame?: string) => {
    // О просьбе Chrome сообщает только сессии с включённым Page; у главной его включает подключение.
    if (frame) await page.cdp('Page.enable', {}, { frame })

    await page.cdp('Page.setInterceptFileChooserDialog', { enabled: true }, { frame })
  }

  if (!page.tab.holdsChooser) {
    await hold()
    page.tab.holdsChooser = true
  }

  const frames = await page.frameTargets()

  await Promise.all(frames.map(({ frameId }) => hold(frameId).catch(() => undefined)))
}

/** Просьба страницы о файле, если она ещё жива; взятая второй раз не отдаётся. */
const takeChooser = (page: Page): FileChooser | null => {
  const { chooser } = page.tab

  page.tab.chooser = undefined

  return chooser && Date.now() - chooser.at < CHOOSER_MS ? chooser : null
}

const waitChooser = async (page: Page): Promise<FileChooser | null> => {
  for (let waited = 0; waited < CHOOSER_WAIT_MS; waited += CHOOSER_POLL_MS) {
    if (page.tab.chooser) return takeChooser(page)

    await page.motion.sleep(CHOOSER_POLL_MS, page.signal)
  }

  return null
}

const NO_CHOOSER =
  'Nothing was attached: that did not make the page ask for a file. It may have opened a menu - take a snapshot, click its upload item, then call upload without ref. For a drop area without a button pass drop: true.'

const fillChooser = async (page: Page, chooser: FileChooser, files: readonly string[]) => {
  if (chooser.node === null) {
    throw new BrowserError(
      'bad-request',
      'This page opens its own file picker that takes no files from here. Nothing was attached: drop them instead - upload with drop: true and the ref of the message field or the drop area.',
    )
  }
  if (files.length > 1 && !chooser.isMultiple) {
    throw new BrowserError(
      'bad-request',
      'The page takes one file at a time here. Nothing was attached: upload them one by one.',
    )
  }

  await page.cdp(
    'DOM.setFileInputFiles',
    { files: [...files], backendNodeId: chooser.node },
    { frame: chooser.frame },
  )
}

/** Файл в поле выбора файла по ссылке снимка; ссылка не на него - false. */
export const fillFileInput = async (
  page: Page,
  ref: string,
  files: readonly string[],
): Promise<boolean> => {
  if (!(await callOn<boolean>(page, ref, IS_FILE_INPUT))) return false

  await nodeCdp(page, ref, 'DOM.setFileInputFiles', { files: [...files] })

  return true
}

/**
 * Приложить файлы туда, где их просят (ADR 0302): в само поле, по кнопке загрузки (ref) - нажать её и
 * ответить на просьбу страницы, а без ref - на просьбу, которую вызвало прошлое нажатие.
 */
export const attachFiles = async (
  page: Page,
  ref: string | undefined,
  files: readonly string[],
): Promise<void> => {
  if (ref && (await fillFileInput(page, ref, files))) return

  if (ref) {
    page.tab.chooser = undefined
    page.tab.awaitsChooser = true

    try {
      await click(page, { ref })
    } catch (error) {
      page.tab.awaitsChooser = false

      throw error
    }
  }

  const chooser = ref
    ? await waitChooser(page).finally(() => {
        page.tab.awaitsChooser = false
      })
    : takeChooser(page)

  if (!chooser) throw new BrowserError('bad-request', NO_CHOOSER)

  await fillChooser(page, chooser, files)
}

/** Бросить файлы на элемент, как перетаскивают из папки: для полей и мест без кнопки загрузки. */
export const dropFiles = async (page: Page, ref: string, files: readonly string[]) => {
  const at = await aimOf(page, { ref })
  const data = { items: [], files: [...files], dragOperationsMask: 1 }

  await moveTo(page, at, 'move')

  for (const type of ['dragEnter', 'dragOver', 'drop']) {
    await page.cdp('Input.dispatchDragEvent', { type, x: at.x, y: at.y, data })
  }
}

/** Скрипт, который сам собрал бы файл и положил его на страницу: мимо проверки. */
const MAKES_FILES =
  /\bnew\s+(?:File|DataTransfer|ClipboardItem)\b|\bshow(?:OpenFile|Directory)Picker\b|\.files\s*=[^=]/

export const makesFiles = (script: string): boolean => MAKES_FILES.test(script)

/** Сочетание вставки: в проекте с замком сначала смотрят, что в буфере. */
const PASTES =
  /^(?:(?:Control|Meta|ControlOrMeta|Shift|Alt)\+)*(?:(?:Control|Meta|ControlOrMeta)\+(?:Shift\+)?(?:Key)?V|Shift\+Insert)$/i

export const isPaste = (keys: readonly string[]): boolean => keys.some((key) => PASTES.test(key))
