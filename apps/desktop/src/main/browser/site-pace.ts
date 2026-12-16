import { BrowserError } from './browser-error'
import { BRISK_PACE, CAREFUL_PACE } from './human-motion'
import type { Pace } from './human-motion'
import type { Page } from './page'

/**
 * Темп руки в браузере по сайту (ADR 0216). Сайт, где за подозрительную руку банят аккаунт или
 * бьют капчей, получает прежнюю осторожную руку: соцсети, рынки, банки и платежи, вход в
 * аккаунты, работа и знакомства - и любая страница, на которой стоит защита от ботов. На
 * остальных рука быстрая, как у Computer Use: тот же путь, удержание и ритм, только короче.
 */

/** Сайты, где ошибка стоит дорого: домен и все его поддомены. */
export const CAREFUL_SITES = [
  // Соцсети и мессенджеры.
  'facebook.com',
  'messenger.com',
  'instagram.com',
  'threads.net',
  'threads.com',
  'whatsapp.com',
  'linkedin.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
  'reddit.com',
  'pinterest.com',
  'snapchat.com',
  'discord.com',
  'telegram.org',
  'vk.com',
  'ok.ru',
  'quora.com',
  'tumblr.com',
  'youtube.com',
  'twitch.tv',
  // Аккаунты Google, Apple, Microsoft.
  'google.com',
  'apple.com',
  'icloud.com',
  'live.com',
  'microsoftonline.com',
  'microsoft.com',
  // Рынки, билеты, путешествия.
  'amazon.com',
  'amazon.co.uk',
  'amazon.de',
  'ebay.com',
  'etsy.com',
  'aliexpress.com',
  'walmart.com',
  'mercadolibre.com',
  'airbnb.com',
  'booking.com',
  'ticketmaster.com',
  'stubhub.com',
  // Работа и фриланс.
  'upwork.com',
  'fiverr.com',
  'indeed.com',
  'glassdoor.com',
  'hh.ru',
  'craigslist.org',
  // Деньги.
  'paypal.com',
  'stripe.com',
  'wise.com',
  'revolut.com',
  'coinbase.com',
  'binance.com',
  'kraken.com',
  // Знакомства.
  'tinder.com',
  'bumble.com',
  'match.com',
  'hinge.co',
] as const

/**
 * Следы защиты от ботов на странице: адреса её скриптов и фреймов. Такие защиты смотрят как раз на
 * руку - путь мыши, удержание, ритм набора.
 */
const GUARD_MARKS = [
  'captcha-delivery.com',
  'datadome',
  'perimeterx',
  'px-cdn.net',
  'px-cloud.net',
  'pxchk.net',
  '/akam/',
  'akamaihd.net/sensor',
  'challenges.cloudflare.com',
  'hcaptcha.com',
  'recaptcha',
  'arkoselabs.com',
  'funcaptcha.com',
  'kasada',
  'fpjs.io',
  'fingerprintjs',
  'incapsula',
  'imperva',
  'shapesecurity',
  'online-metrix.net',
  'iovation',
  'biocatch',
  'nudata',
  'forter.com',
  'siftscience',
]

/** Куки защит от ботов, которые видит страница. */
const GUARD_COOKIES = /(?:^|;\s*)(?:datadome|_px\w*|_abck|bm_sz|ak_bmsc|reese84|incap_ses_\w+)=/

/**
 * Скрипт в странице: её адрес и первая найденная защита. Только чтение: адреса загруженного
 * (performance) и куки, ничего не меняет и в странице не остаётся.
 */
const PROBE = `(() => {
  const marks = ${JSON.stringify(GUARD_MARKS)};
  const urls = performance.getEntriesByType('resource').map((entry) => entry.name)
    .concat([...document.scripts].map((script) => script.src), [...document.querySelectorAll('iframe')].map((frame) => frame.src));
  const url = urls.find((one) => one && marks.some((mark) => one.includes(mark)));
  const cookie = ${GUARD_COOKIES.toString()}.test(document.cookie);
  return { origin: location.origin, guard: url ? new URL(url, location.href).hostname : cookie ? 'bot cookie' : '' };
})()`

/** Осторожность на сайте вкладки: где решили, чем и когда. */
export type SiteCare = { origin: string; isCareful: boolean; why: string; checkedAt: number }

/** Быстрый темп перепроверяется так часто: защита грузится и после первого действия. */
const RECHECK_MS = 20_000

const hostOf = (url: string): string | null => {
  try {
    const { protocol, hostname } = new URL(url)

    return protocol === 'http:' || protocol === 'https:' ? hostname.toLowerCase() : null
  } catch {
    return null
  }
}

const originOf = (url: string): string => {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

/** Сайт из списка осторожных: сам домен или его поддомен. */
export const isCarefulHost = (host: string): boolean =>
  CAREFUL_SITES.some((site) => host === site || host.endsWith(`.${site}`))

/** Свой компьютер: локальная разработка банить не умеет. */
const isLocalHost = (host: string): boolean =>
  host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost')

type Probe = { origin: string; guard: string }

const probe = async (page: Page): Promise<Probe | null> => {
  try {
    const answer = await page.cdp<{ result?: { value?: Probe } }>('Runtime.evaluate', {
      expression: PROBE,
      returnByValue: true,
      silent: true,
    })

    return answer.result?.value ?? null
  } catch (error) {
    // Stop и отмена - ответ модели как есть; страница без скриптов - решим по адресу.
    if (error instanceof BrowserError && (error.code === 'stopped' || error.code === 'aborted')) {
      throw error
    }

    return null
  }
}

/** Решить заново по адресу и странице. */
const judge = async (page: Page, now: number): Promise<SiteCare> => {
  const host = hostOf(page.tab.url)
  const origin = originOf(page.tab.url)

  if (host && isCarefulHost(host)) return { origin, isCareful: true, why: host, checkedAt: now }
  if (host && isLocalHost(host)) return { origin, isCareful: false, why: host, checkedAt: now }

  const seen = await probe(page)
  const seenHost = seen ? hostOf(seen.origin) : null

  // Адрес вкладки отстал от страницы (переход без события) - судим по странице.
  if (seenHost && isCarefulHost(seenHost)) {
    return { origin: seen?.origin ?? origin, isCareful: true, why: seenHost, checkedAt: now }
  }

  if (seen?.guard) {
    return { origin: seen.origin, isCareful: true, why: seen.guard, checkedAt: now }
  }

  return { origin: seen?.origin || origin, isCareful: false, why: '', checkedAt: now }
}

/**
 * Темп руки для действия во вкладке: осторожный на сайтах из списка и под защитой от ботов,
 * быстрый на остальных. Решение помнит вкладка: осторожность сайта - пока на нём, быстрый темп
 * перепроверяется раз в RECHECK_MS.
 */
export const sitePace = async (page: Page, now = Date.now()): Promise<Pace> => {
  const known = page.tab.care
  const origin = originOf(page.tab.url)
  const isFresh =
    known !== undefined &&
    known.origin === origin &&
    (known.isCareful || now - known.checkedAt < RECHECK_MS)
  const care = isFresh ? known : await judge(page, now)

  page.tab.care = care

  return care.isCareful ? CAREFUL_PACE : BRISK_PACE
}
