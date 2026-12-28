import { stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Tool } from '@modelcontextprotocol/sdk/types.js'

import {
  parseTabReference,
  formatTabReference,
} from '@agentic-workstation/browser-protocol/tab-reference'

import { ArgumentError, stringListArg } from '../native-tools'
import type { NativeCall } from '../native-tools'
import type { AgentCall, WantedTab } from '../../../browser/browser-agent'
import { REF_PATTERN } from '../../../browser/frame-refs'
import type { Page } from '../../../browser/page'
import type { Target } from '../../../browser/page-nodes'
import { pagePoint } from '../../../browser/page-point'
import { realPathInside } from '../../../browser/project-files'

/** Вызов инструмента → вызов агента браузера: процесс, его разговор, проект и папка работы. */
export const agentCall = (call: NativeCall): AgentCall => ({
  launchId: call.launch?.id ?? null,
  conversationId: call.launch?.conversationId ?? null,
  projectPath: call.launch?.projectPath ?? null,
  workDir: call.launch?.workDir ?? null,
  signal: call.signal,
  pinnedProfile: call.launch?.pin?.browserProfile ?? null,
  guardsFiles: Boolean(call.files),
})

/** Домен хоста: два последних слова, у «co.uk» и подобных - три. */
const siteOf = (host: string): string => {
  const labels = host.toLowerCase().split('.')
  const second = labels.at(-2) ?? ''
  const short = (labels.at(-1)?.length ?? 0) === 2 && /^(co|com|org|net|gov|edu|ac)$/.test(second)

  return labels.slice(short ? -3 : -2).join('.')
}

/**
 * Можно ли процессу с закреплением (ADR 0114) открыть адрес: только https/http на сайтах из
 * закрепления (с их доменом - Outlook ходит по поддоменам). Без закрепления - можно всё.
 * Иначе описание встречи могло бы уговорить модель унести прочитанное в адресе чужого сайта.
 */
export const pinnedSiteAllows = (url: string, hosts: readonly string[] | undefined): boolean => {
  if (!hosts?.length || url === '') return true

  try {
    const target = new URL(url)

    return (
      (target.protocol === 'https:' || target.protocol === 'http:') &&
      hosts.some((host) => siteOf(host) === siteOf(target.hostname))
    )
  } catch {
    return false
  }
}

const tabById = (tabId: number): WantedTab => ({
  profileKey: null,
  tabId,
  launch: null,
  title: null,
})

/**
 * Какая вкладка: ссылка `chrome-tab:<профиль>/<id>@<метка>` (с заголовком после неё - тоже),
 * `профиль/id` или просто номер вкладки. Не задана - undefined: текущая вкладка сессии.
 */
export const tabArg = (args: Record<string, unknown>): WantedTab | undefined => {
  const value = args['tab']

  if (value === undefined || value === null || value === '') return undefined

  if (typeof value === 'number' && Number.isInteger(value)) return tabById(value)

  if (typeof value === 'string') {
    if (/^\d+$/.test(value.trim())) return tabById(Number(value.trim()))

    const reference = parseTabReference(value)

    if (reference) return reference
  }

  throw new ArgumentError(
    '"tab" must be a tab reference like chrome-tab:abcd1234/42 (from "tabs", "open" or the user) or a tab id.',
  )
}

/** Ссылка на элемент из снимка: e12, во фрейме - f2e7. */
export function refArg(args: Record<string, unknown>, required: true): string
export function refArg(args: Record<string, unknown>, required?: false): string | undefined
export function refArg(args: Record<string, unknown>, required = false): string | undefined {
  const value = args['ref']

  if (typeof value === 'string' && REF_PATTERN.test(value.trim())) return value.trim()

  if ((value === undefined || value === null || value === '') && !required) return undefined

  throw new ArgumentError(
    '"ref" must be an element ref from the snapshot, like e12 (or f2e7 inside a frame).',
  )
}

/**
 * Точка модели - в пикселях картинки видимой части (ADR 0301), в пиксели страницы её переводит
 * pagePoint; задана только одна координата - ошибка.
 */
export const pointArg = (args: Record<string, unknown>): { x: number; y: number } | undefined => {
  const { x, y } = args

  if (x === undefined && y === undefined) return undefined

  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    throw new ArgumentError('"x" and "y" must both be numbers (pixels of the screenshot).')
  }

  return { x: Math.round(x), y: Math.round(y) }
}

/** Куда нажать: элемент (ref) или точка (x, y), уже в пикселях страницы, - одно из двух. */
export const targetArg = async (
  page: Page,
  args: Record<string, unknown>,
  expect?: string,
): Promise<Target> => {
  const ref = refArg(args)
  const point = pointArg(args)

  if (ref) return { ref }

  if (point) return pagePoint(page, point, { kind: 'press', expect })

  throw new ArgumentError('Pass "ref" (from the snapshot) or "x" and "y".')
}

/**
 * Подпись того, что модель хочет нажать (ADR 0119). Нет - undefined; пустая - ошибка: молча
 * нажать без сверки, которую модель попросила, нельзя.
 */
export const expectArg = (args: Record<string, unknown>): string | undefined => {
  const value = args['expect']

  if (value === undefined || value === null) return undefined

  if (typeof value !== 'string' || !value.trim()) {
    throw new ArgumentError(
      '"expect" must be the label you mean to click, like "Accept" (a non-empty string).',
    )
  }

  return value.trim()
}

/**
 * Адрес для перехода: без схемы - https (модель часто пишет example.com); javascript: и
 * адреса Chrome (chrome://) не открываются - в них агенту нечего делать.
 */
/** Что делать с тем, куда расширение не пускают: Computer Use (ADR 0057), если он есть. */
export const COMPUTER_HINT =
  'To work there, use the computer tools of the Computer Use connector if you have them.'

export const urlArg = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return ''

  if (typeof value !== 'string') throw new ArgumentError('"url" must be a string.')

  const trimmed = value.trim()
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`

  try {
    const url = new URL(withScheme)

    if (!['http:', 'https:', 'about:', 'file:', 'data:'].includes(url.protocol)) {
      throw new ArgumentError(
        `Can't open ${url.protocol} addresses: Chrome keeps extensions out of them. ${COMPUTER_HINT}`,
      )
    }

    return url.href
  } catch (error) {
    if (error instanceof ArgumentError) throw error

    throw new ArgumentError(`"${trimmed}" is not a web address.`)
  }
}

/**
 * Адрес file: - только внутри папки разговора (проект, у сценария - его worktree), по
 * настоящему пути. Распакованное расширение по умолчанию читает file:, и без этой проверки
 * страница уговорила бы модель открыть ~/.ssh или ключи в соседней папке.
 */
export const allowedUrl = async (
  url: string,
  workDir: string | null,
  hosts?: readonly string[],
): Promise<string> => {
  if (!pinnedSiteAllows(url, hosts)) {
    throw new ArgumentError(
      `This run may open only ${hosts?.join(', ') ?? ''} and its subdomains; ${url} is outside it.`,
    )
  }

  if (!url.startsWith('file:')) return url

  const path = fileURLToPath(url)
  const inside = workDir ? await realPathInside(workDir, path) : null

  if (!inside) {
    throw new ArgumentError(
      workDir
        ? `file: addresses open only existing files inside this conversation's project folder (${workDir}); ${path} is not one. Ask the user if they want it opened.`
        : "file: addresses open only inside a conversation's project folder, and this call has none.",
    )
  }

  return url
}

/** Ссылка на вкладку страницы - её модель передаёт дальше в аргументе tab. */
export const referenceOf = (page: Page): string =>
  formatTabReference({
    profileKey: page.tab.profileKey,
    tabId: page.tab.tabId,
    launch: page.tab.launch || null,
  })

/**
 * Отказ по файлу вне проекта. Файл назвал сам человек - путь через окно выбора файла рукой
 * Computer Use (ADR 0162), а не «положи в проект»: иначе модель отдаёт шаг человеку.
 */
const outsideProject = (file: string, workDir: string) =>
  `"${file}" is outside this conversation's project folder (${workDir}). Upload sends only files from that folder, so a web page can't make you send other files from this computer. If the user named this file for this upload, pick it in the system file dialog instead: click the page's upload button and choose the file with the Computer Use connector. Without Computer Use, ask the user to put the file into the project.`

/**
 * Файлы для поля загрузки: существующие файлы внутри папки разговора (проект, у сценария -
 * worktree), по настоящему пути после ссылок. Страница может уговорить модель «приложить»
 * ~/.ssh/id_ed25519 - поэтому всё остальное с диска загрузка не берёт. Ответ - настоящие пути:
 * подмена ссылки между проверкой и чтением Chrome ничего не даст.
 */
export const filesArg = async (args: Record<string, unknown>, workDir: string | null) => {
  const files = stringListArg(args, 'files')

  if (!files.length) throw new ArgumentError('"files" must list absolute file paths.')

  if (!workDir) {
    throw new ArgumentError("Upload needs a conversation's project folder, and this call has none.")
  }

  const real: string[] = []

  for (const file of files) {
    const info = isAbsolute(file) ? await stat(file).catch(() => null) : null

    if (!info?.isFile())
      throw new ArgumentError(`"${file}" is not an existing file (absolute path).`)

    const inside = await realPathInside(workDir, file)

    if (!inside) throw new ArgumentError(outsideProject(file, workDir))

    real.push(inside)
  }

  return real
}

/** Аргумент tab в схемах инструментов. */
export const TAB_PROPERTY = {
  tab: {
    type: 'string',
    description:
      'Tab reference (chrome-tab:<profile>/<id>@<launch>) from "tabs", "open" or the user. Default: the tab you used last.',
  },
} as const

export const REF_PROPERTY = {
  ref: {
    type: 'string',
    description:
      'Element ref from a snapshot or evaluate, like e12 (f2e7 - inside frame f2). It stays with its element until the page navigates.',
  },
} as const

export const POINT_PROPERTIES = {
  x: {
    type: 'number',
    description:
      'Instead of ref: X in pixels of the screenshot of the visible part, as you see it in the picture.',
  },
  y: { type: 'number', description: 'Y in pixels of the same screenshot.' },
} as const

export const schema = (
  properties: Record<string, object>,
  required: string[] = [],
): Tool['inputSchema'] => ({ type: 'object', properties, ...(required.length ? { required } : {}) })
