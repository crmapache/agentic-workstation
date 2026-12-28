import { formatTabReference } from '@agentic-workstation/browser-protocol/tab-reference'

import { BrowserError } from './browser-error'
import type { Page } from './page'
import { PageWatch, waitedText, pageWaitPlan } from './page-settle'

const WAIT_POLL_MS = 250

/** Шапка ответа о вкладке: ссылка, адрес, заголовок. */
export const pageHeader = async (page: Page): Promise<string> => {
  const info = await page.info()
  const reference = formatTabReference({
    profileKey: page.tab.profileKey,
    tabId: page.tab.tabId,
    launch: page.tab.launch || null,
  })

  return [`Tab: ${reference}`, `URL: ${info?.url ?? ''}`, `Title: ${info?.title ?? ''}`].join('\n')
}

/** Страница ушла на другой документ посреди вопроса: ответа нет, но это ещё не ошибка. */
const isNavigating = (error: unknown): boolean =>
  error instanceof BrowserError &&
  error.code === 'cdp' &&
  /context was destroyed|cannot find (default )?(execution )?context|inspected target navigated|target closed/i.test(
    error.message,
  )

/**
 * Есть ли текст на странице. Ищет сама страница, а в IDE приходит одно да или нет: весь текст
 * длинной страницы четыре раза в секунду гонять через native messaging незачем. Страница
 * посреди перехода отвечает «ещё нет» (null), а не ошибкой.
 */
const pageHas = async (page: Page, text: string): Promise<boolean | null> => {
  try {
    const result = await page.cdp<{ result?: { value?: unknown } }>('Runtime.evaluate', {
      expression: `(() => { const body = document.body; return body ? body.innerText.includes(${JSON.stringify(text)}) : false })()`,
      returnByValue: true,
    })

    return typeof result.result?.value === 'boolean' ? result.result.value : null
  } catch (error) {
    if (isNavigating(error)) return null

    throw error
  }
}

/**
 * Подождать: текст появился, текст пропал или страница поменялась и затихла (не дольше seconds). Опрос по тексту страницы - он
 * работает и в фоновой вкладке, где кадры не рисуются; переход страницы посреди ожидания -
 * не сбой, ждём дальше до срока.
 */
export const waitFor = async (
  page: Page,
  {
    text,
    textGone,
    seconds,
    timeoutMs,
  }: { text?: string; textGone?: string; seconds?: number; timeoutMs: number },
): Promise<string> => {
  if (!text && !textGone) {
    // Ждать по странице, а не по часам (ADR 0216): поменялась и затихла - ответ сразу.
    const waitMs = (seconds ?? 1) * 1000
    const watch = await PageWatch.start(page)

    return waitedText(await watch.settle(pageWaitPlan(waitMs)), waitMs)
  }

  const deadline = Date.now() + timeoutMs

  for (;;) {
    if (text && (await pageHas(page, text)) === true) return `"${text}" is on the page.`

    if (textGone && (await pageHas(page, textGone)) === false) {
      return `"${textGone}" is gone from the page.`
    }

    if (Date.now() > deadline) {
      throw new BrowserError(
        'timeout',
        text
          ? `"${text}" did not appear in ${timeoutMs / 1000} s.`
          : `"${textGone}" is still on the page after ${timeoutMs / 1000} s.`,
      )
    }

    await new Promise((resolve) => setTimeout(resolve, WAIT_POLL_MS))
  }
}
