import type { Page } from '../../../browser/page'
import { PageWatch, PAGE_AFTER_ACTION } from '../../../browser/page-settle'
import { referenceOf } from './browser-args'

/**
 * Действие во вкладке (ADR 0216): темп руки - по сайту; после действия - дождаться, пока страница
 * затихнет (подгрузка, перерисовка) или перейдёт на другой адрес, и сказать, где вкладка теперь.
 */
export const act = async (page: Page, run: () => Promise<unknown>) => {
  const before = (await page.info())?.url ?? ''

  await page.choosePace()

  const watch = await PageWatch.start(page)

  await run()

  const quiet = await watch.settle(PAGE_AFTER_ACTION)
  const { url, title } = await page.settle(before, undefined, Math.max(0, 150 - quiet.ms))

  return { tab: referenceOf(page), url, title, ...(url !== before ? { navigated: true } : {}) }
}
