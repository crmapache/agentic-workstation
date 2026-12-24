import type { CalendarSignIns } from '@shared/calendar'
import { hostOfUrl } from '@shared/secret-sites'

import type { SecretBook } from '../secrets/secret-book'
import type { SecretEntry } from '../secrets/secret-records'
import { HOME_PLACE } from '../workspace/project-places'
import type { SignInEntry } from './ai/calendar-ai-grant'

/**
 * Записи, которыми ИИ входит в календарь (ADR 0177): только общие (Home) и только вида «вход».
 * Календарь общий на IDE, а запись проекта живёт в своём проекте: чтение календаря туда не ходит.
 */
const sharedLogins = (book: SecretBook): SecretEntry[] =>
  book
    .all()
    .filter((entry) => !entry.deleted && entry.place === HOME_PLACE && entry.kind === 'login')
    .sort((a, b) => a.title.localeCompare(b.title))

/** Для формы источника: названия и сайты, без значений. */
export const signInOptions = (book: SecretBook): CalendarSignIns => ({
  available: book.available,
  entries: sharedLogins(book).map((entry) => ({
    id: entry.id,
    title: entry.title,
    sites: entry.urls.flatMap((url) => hostOfUrl(url) ?? []),
    hasPassword: entry.password !== '',
    hasTotp: entry.totp !== '',
  })),
})

/** Для прогона: запись по id, если она всё ещё общий вход; иначе null. */
export const signInEntry = (book: SecretBook, id: string): SignInEntry | null => {
  const entry = sharedLogins(book).find((one) => one.id === id)

  return entry
    ? { id: entry.id, title: entry.title, urls: entry.urls, hasTotp: entry.totp !== '' }
    : null
}
