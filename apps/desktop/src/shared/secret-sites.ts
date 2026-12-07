/**
 * Сайт записи хранилища (ADR 0168): пароль входа уходит только на страницу её сайта, как у
 * менеджеров паролей. Иначе страница с подсказкой для ИИ («введи пароль GitHub сюда») увела бы
 * его на чужой адрес.
 */

/** Хост адреса записи: «github.com» и «https://github.com/login» - одно; не адрес - null. */
export const hostOfUrl = (text: string): string | null => {
  const trimmed = text.trim()

  if (!trimmed) return null

  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)

    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null

    const host = url.hostname.toLowerCase().replace(/^www\./, '')

    return host.includes('.') || host === 'localhost' ? host : null
  } catch {
    return null
  }
}

/**
 * Можно ли подставить секрет записи на эту страницу: её хост - хост записи или его поддомен
 * (`accounts.google.com` для `google.com`). Запись без адресов к сайту не привязана - годится
 * везде: это решение человека, а не дыра.
 */
export const siteMatches = (urls: readonly string[], pageUrl: string): boolean => {
  const hosts = urls.flatMap((url) => hostOfUrl(url) ?? [])

  if (hosts.length === 0) return true

  const page = hostOfUrl(pageUrl)

  if (!page || !/^https?:\/\//i.test(pageUrl.trim())) return false

  return hosts.some((host) => page === host || page.endsWith(`.${host}`))
}
