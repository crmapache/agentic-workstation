import { hostOfUrl } from './secret-sites'
import { SERVICE_CATALOG } from './service-catalog.generated'

/**
 * Значок записи хранилища (ADR 0254). Человек выбирает его в форме, ИИ - через vault_update; пока не
 * выбран, подбирается сам по имени, сайту и переменным. Здесь - имена значков и подбор: их знают и
 * окно, и главный процесс. Рисунки и тона логотипов - в дизайн-системе (ServiceIcon), общих
 * значков - у окна.
 */

/** Группы логотипов в выборе значка - по тому, где сервисом пользуются. */
export const SERVICE_GROUPS = [
  'work',
  'development',
  'ai',
  'communication',
  'business',
  'life',
  'hardware',
] as const

export type ServiceGroup = (typeof SERVICE_GROUPS)[number]

/** Сервис с логотипом: по каким хостам и словам имени записи его узнать. */
export type ServiceEntry = {
  id: string
  name: string
  group: ServiceGroup
  hosts: string[]
  words: string[]
}

/** Общие значки - когда у записи нет сервиса: ноутбук, роутер, банк, VPN. */
export const GENERAL_ICONS = [
  'key',
  'lock',
  'shield',
  'user',
  'team',
  'company',
  'briefcase',
  'bank',
  'card',
  'wallet',
  'laptop',
  'monitor',
  'phone',
  'router',
  'server',
  'database',
  'cloud',
  'globe',
  'code',
  'terminal',
  'mail',
  'chat',
  'document',
  'camera',
  'printer',
  'tv',
  'house',
  'car',
  'plane',
  'health',
  'school',
  'shop',
  'game',
  'music',
  'government',
  'star',
] as const

export type GeneralIcon = (typeof GENERAL_ICONS)[number]

/**
 * Начала слов в имени записи, по которым встаёт общий значок. На трёх языках, на которых пишут
 * имена: значок - подсказка глазу, и промах стоит одного выбора в форме.
 */
const GENERAL_WORDS: Partial<Record<GeneralIcon, readonly string[]>> = {
  bank: ['bank', 'banco', 'банк'],
  shield: ['vpn'],
  laptop: ['laptop', 'macbook', 'ноутбук', 'ноут'],
  router: ['router', 'wifi', 'wi-fi', 'роутер', 'вайфай'],
  server: ['server', 'ssh', 'vps', 'сервер'],
  database: ['database', 'база данных', 'базы данных'],
  mail: ['mail', 'email', 'smtp', 'imap', 'почт', 'correo'],
  phone: ['phone', 'телефон', 'celular'],
}

const SERVICE_IDS: ReadonlySet<string> = new Set(SERVICE_CATALOG.map((service) => service.id))

export const isServiceIcon = (id: string): boolean => SERVICE_IDS.has(id)

export const isGeneralIcon = (id: string): id is GeneralIcon =>
  GENERAL_ICONS.some((one) => one === id)

/** Есть ли такой значок в этой версии: запись с другого компьютера может нести новее. */
export const isSecretIcon = (id: string): boolean => isServiceIcon(id) || isGeneralIcon(id)

const LETTER = /[\p{L}\p{N}]/u

/** Где слово стоит в тексте отдельным словом; prefix - хватит и начала слова. Нет - -1. */
const wordIndex = (text: string, word: string, prefix = false): number => {
  for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + 1)) {
    const before = text[at - 1] ?? ' '
    const after = text[at + word.length] ?? ' '

    if (!LETTER.test(before) && (prefix || !LETTER.test(after))) return at
  }

  return -1
}

/** Части имени: «Work - Box (admin)» - «work», «box», «admin» с местом, где каждая начинается. */
const titleParts = (title: string) =>
  [...title.matchAll(/[^-–—|/:,()[\]]+/g)].map((match) => ({
    at: match.index + (match[0].length - match[0].trimStart().length),
    text: match[0].trim(),
  }))

/**
 * Сервис, названный в имени раньше всех: имя пишет человек, и первым он называет то, чей это вход
 * («Jira (Atlassian)» - Jira). С одного места - длиннее слово: «google cloud», а не «google».
 * Имя сервиса, которое ещё и обычное слово (Box, Render), - только целой частью имени записи.
 */
const serviceInTitle = (title: string): string | null => {
  const text = title.toLowerCase()
  const parts = titleParts(text)
  let best: { id: string; at: number; length: number } | null = null

  for (const { id, name, words } of SERVICE_CATALOG) {
    const places = words.map((word) => ({ at: wordIndex(text, word), length: word.length }))
    const part = parts.find((one) => one.text === name.toLowerCase())

    if (part) places.push({ at: part.at, length: name.length })

    for (const { at, length } of places) {
      if (at < 0) continue
      if (!best || at < best.at || (at === best.at && length > best.length))
        best = { id, at, length }
    }
  }

  return best?.id ?? null
}

/** Сервис по сайтам: его хост или поддомен, из нескольких подходящих - самый точный. */
const serviceOfHosts = (hosts: readonly string[]): string | null => {
  for (const host of hosts) {
    let best: { id: string; length: number } | null = null

    for (const { id, hosts: own } of SERVICE_CATALOG) {
      for (const one of own) {
        const fits = host === one || host.endsWith(`.${one}`)

        if (fits && one.length > (best?.length ?? 0)) best = { id, length: one.length }
      }
    }

    if (best) return best.id
  }

  return null
}

/** Сервис на своём домене компании: «jira.acme.com», «gitlab.internal.acme.com». */
const serviceOfLabels = (hosts: readonly string[]): string | null => {
  const labels = hosts.flatMap((host) => host.split('.').slice(0, -2))

  return labels.find(isServiceIcon) ?? null
}

/** Общий значок по словам имени - тоже тот, что назван раньше. */
const generalInTitle = (title: string): GeneralIcon | null => {
  const text = title.toLowerCase()
  const found = GENERAL_ICONS.flatMap((id) =>
    (GENERAL_WORDS[id] ?? []).map((word) => ({ id, at: wordIndex(text, word, true) })),
  ).filter(({ at }) => at >= 0)

  return found.toSorted((a, b) => a.at - b.at)[0]?.id ?? null
}

export type IconSource = { title: string; urls: readonly string[]; vars: readonly string[] }

/**
 * Значок, который запись получает сама: сервис из имени, потом по сайту, потом по домену
 * компании, потом по именам переменных (STRIPE_KEY), и только затем общий по словам имени. Имя
 * раньше сайта: за одним входом Google или Microsoft стоят разные сервисы, а человек пишет, какой.
 * Не узнали - null: значок вида записи.
 */
export const autoIcon = ({ title, urls, vars }: IconSource): string | null => {
  const hosts = urls.flatMap((url) => hostOfUrl(url) ?? [])

  return (
    serviceInTitle(title) ??
    serviceOfHosts(hosts) ??
    serviceOfLabels(hosts) ??
    serviceInTitle(vars.join(' ').replaceAll('_', ' ')) ??
    generalInTitle(title)
  )
}
