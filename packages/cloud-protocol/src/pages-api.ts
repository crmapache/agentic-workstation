import { z } from 'zod'

/**
 * Публичные страницы артефактов (ADR 0279). Приватную страницу облако видит только шифром; публичную
 * IDE отдаёт ему открыто - её и так откроет любой, у кого есть ссылка. Живут они на своём домене:
 * чужое содержание не соседствует ни с облаком, ни с сайтом продукта.
 */

/** Адрес публичных страниц; IDE и проверки могут подставить свой. */
export const PAGES_URL = 'https://agentic-workstation-pages.mzpizote.com'

/** Имя страницы в ссылке: 14 знаков из 58 - больше 80 бит, перебором её не найти. */
export const PAGE_KEY = /^[1-9A-HJ-NP-Za-km-z]{14}$/

export const pageLink = (key: string, base: string = PAGES_URL): string => `${base}/${key}`

/** Содержание страницы одной частью файла (api.ts): больше - уже не страница. */
export const MAX_PAGE_BYTES = 1024 * 1024

/** Сколько страниц открывает один аккаунт. */
export const MAX_ACCOUNT_PAGES = 500

/** Файлы публичной страницы едут теми же частями, что файлы аккаунта, но открыто: `p<страница>_<отпечаток>`. */
export const pageFileId = (key: string, src: string): string =>
  `p${key}_${src.replace(/^asset:/, '').slice(0, 40)}`

const pageKey = z.string().regex(PAGE_KEY)

export const publishSchema = z.object({
  /** null - страницы ещё нет: сервер придумает ей имя. */
  key: pageKey.nullable(),
  /** Гости могут комментировать. */
  guests: z.boolean(),
  /** Подпись автора в комментариях. */
  owner: z.string().trim().min(1).max(40),
  palette: z.string().max(20),
  project: z.string().max(120).optional(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Содержание (ArtifactDoc кита): сервер проверяет его той же схемой, что и IDE. */
  doc: z.record(z.string(), z.unknown()),
})
export type PublishRequest = z.infer<typeof publishSchema>

/**
 * missing - файлы, которых на сервере ещё нет: IDE досылает их частями и повторяет запрос. Пока не
 * дошёл последний, по ссылке открывается прежняя страница.
 */
export type PublishResponse = { key: string; published: boolean; missing: string[] }

export const pageKeySchema = z.object({ key: pageKey })
/** Действие автора: само действие проверяет схема кита (comments/act). */
export const pageActSchema = z.object({ key: pageKey, act: z.record(z.string(), z.unknown()) })

/** Ветки страниц аккаунта, поменявшиеся после since; чистый список - без удалённых страниц. */
export type PageThreadsResponse = {
  revision: number
  pages: { key: string; threads: unknown[] }[]
  /** Поместилось не всё: спросить дальше с этого revision. */
  more?: boolean
}

/** Почему гость жалуется на страницу. */
export const REPORT_REASONS = ['spam', 'privacy', 'harmful'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]
