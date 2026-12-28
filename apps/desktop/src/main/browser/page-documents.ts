import { BrowserError } from './browser-error'
import type { Page } from './page'

/**
 * Какой документ стоит во фреймах вкладки (ADR 0301). Документ узнаётся по loaderId: он новый у
 * каждой загрузки и прежний, когда сайт сам меняет адрес (pushState). По нему ссылки снимка живут,
 * пока жив документ, и не достаются узлам следующего: у другого процесса номера узлов те же.
 */

type FrameTree = { frame: { id: string; loaderId?: string }; childFrames?: FrameTree[] }

/**
 * Фреймы одной сессии отладчика (session - id фрейма другого процесса, undefined - вкладка) и их
 * документы, корень - первым. Chrome не ответил - пусто.
 */
export const documentsOf = async (
  page: Page,
  session: string | undefined,
): Promise<Map<string, string>> => {
  const documents = new Map<string, string>()
  const walk = ({ frame, childFrames = [] }: FrameTree) => {
    if (frame.loaderId) documents.set(frame.id, frame.loaderId)

    for (const child of childFrames) walk(child)
  }

  try {
    const { frameTree } = await page.cdp<{ frameTree?: FrameTree }>(
      'Page.getFrameTree',
      {},
      { frame: session },
    )

    if (frameTree) walk(frameTree)
  } catch (error) {
    if (!(error instanceof BrowserError) || !['cdp', 'no-frame', 'timeout'].includes(error.code)) {
      throw error
    }
  }

  return documents
}

/** Главный документ вкладки сейчас; Chrome не назвал его - null. */
const mainDocument = async (page: Page): Promise<string | null> => {
  const [document] = (await documentsOf(page, undefined)).values()

  return document ?? null
}

/**
 * Перед тем как давать ссылки (снимок, элемент из скрипта): документ сменился без нас, событие не
 * дошло, - прежние ссылки не должны достаться новому. Не узнать - остаётся как есть: событие
 * перехода сбросит их само.
 */
export const openDocument = async (page: Page): Promise<void> => {
  const document = await mainDocument(page)

  if (document !== null) page.tab.refs.settle(document)
}

/**
 * Адрес вкладки менялся (RefBook.doubt) - сверить документ: сайт сменил адрес сам - ссылки живы,
 * открылась новая страница - уходят. Не узнать - тоже уходят: чужую кнопку по ним не нажать.
 */
export const settleDocument = async (page: Page): Promise<void> => {
  if (!page.tab.refs.isDoubted) return

  page.tab.refs.settle(await mainDocument(page))
}
