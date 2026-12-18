import type { TFunction } from 'i18next'

import type { HarnessItem, HarnessKind, HarnessLevel, HarnessTrigger } from '@shared/harness'
import { HARNESS_KINDS, HARNESS_LEVELS } from '@shared/harness'
import type { ProviderId } from '@shared/providers'

import { TOKENS_THOUSAND } from './harness.constants'
import type { ItemGroup, ItemStatus, ItemSection, HarnessGrouping } from './harness.types'

/** Что показать на плитке: заголовок карточки ИИ или исходное имя, пока карточки нет. */
export const titleOf = (item: HarnessItem): string => item.card?.title ?? item.name

/**
 * Имя, которым элемент зовут, над заголовком плитки и под ним в окне (ADR 0235): команда вызова
 * без слэша («adr», «skill:adr», «@reviewer»), иначе исходное имя (файл хука, раздел инструкций).
 */
export const nameOf = (item: HarnessItem): string =>
  item.trigger.type === 'invoke' && item.trigger.command
    ? item.trigger.command.replace(/^\//, '')
    : item.name

/** Суть: карточка ИИ или описание из самого файла. */
export const summaryOf = (item: HarnessItem): string => item.card?.summary ?? item.rawDescription

const matches = (item: HarnessItem, needle: string): boolean =>
  [titleOf(item), summaryOf(item), item.name, item.group ?? '', ...(item.card?.details ?? [])]
    .join('\n')
    .toLowerCase()
    .includes(needle)

/** Элементы провайдера под фильтром видов и поиском (по карточке, имени и группе). */
export const visibleItems = (
  items: readonly HarnessItem[],
  provider: ProviderId,
  query: string,
  kinds: readonly HarnessKind[],
): HarnessItem[] => {
  const needle = query.trim().toLowerCase()

  return items.filter(
    (item) =>
      item.provider === provider &&
      (kinds.length === 0 || kinds.includes(item.kind)) &&
      (!needle || matches(item, needle)),
  )
}

/** Сколько элементов у каждого провайдера - счётчик вкладки. */
export const countsByProvider = (
  items: readonly HarnessItem[],
): Partial<Record<ProviderId, number>> => {
  const counts: Partial<Record<ProviderId, number>> = {}

  for (const item of items) counts[item.provider] = (counts[item.provider] ?? 0) + 1

  return counts
}

/** Вес в контексте с первого сообщения: только то, что работает. */
const tokensOf = (items: readonly HarnessItem[]): number =>
  items.reduce((sum, item) => sum + (item.inactive ? 0 : item.startTokens), 0)

/** Ось раскладки: имя, какие ключи по порядку, ключ элемента и подпись ключа. */
type Axis<Key extends string> = {
  name: HarnessGrouping
  keys: readonly Key[]
  of: (item: HarnessItem) => Key
  title: (key: Key) => string
}

const LEVEL_AXIS = (t: TFunction): Axis<HarnessLevel> => ({
  name: 'level',
  keys: HARNESS_LEVELS,
  of: (item) => item.level,
  title: (key) => t(`harness.levels.${key}`),
})

const KIND_AXIS = (t: TFunction): Axis<HarnessKind> => ({
  name: 'kind',
  keys: HARNESS_KINDS,
  of: (item) => item.kind,
  title: (key) => t(`harness.kinds.${key}`),
})

const sectionsBy = <Outer extends string, Inner extends string>(
  items: readonly HarnessItem[],
  outer: Axis<Outer>,
  inner: Axis<Inner>,
): ItemSection[] =>
  outer.keys.flatMap((key) => {
    const sectionKey = `${outer.name}:${key}`
    const inSection = items.filter((item) => outer.of(item) === key)
    const groups: ItemGroup[] = inner.keys
      .map((innerKey) => ({
        key: `${sectionKey}/${inner.name}:${innerKey}`,
        kind: inner.name === 'kind' ? (innerKey as HarnessKind) : null,
        title: inner.title(innerKey),
        items: inSection.filter((item) => inner.of(item) === innerKey),
      }))
      .filter((group) => group.items.length > 0)

    return inSection.length
      ? [
          {
            key: sectionKey,
            title: outer.title(key),
            count: inSection.length,
            tokens: tokensOf(inSection),
            groups,
          },
        ]
      : []
  })

/**
 * Разделы вида: уровнями от общего к частному (внутри - видами) или видами (внутри -
 * уровнями). Пустые разделы и группы не показываются.
 */
export const sectionsOf = (
  items: readonly HarnessItem[],
  grouping: HarnessGrouping,
  t: TFunction,
): ItemSection[] =>
  grouping === 'level'
    ? sectionsBy(items, LEVEL_AXIS(t), KIND_AXIS(t))
    : sectionsBy(items, KIND_AXIS(t), LEVEL_AXIS(t))

/**
 * Ключ памяти свёртки (ADR 0235): провайдер и путь раздела или группы. У каждого провайдера своё
 * дерево: раскрытые скиллы Claude Code не раскрывают скиллы Codex.
 */
export const foldKeyOf = (provider: ProviderId, key: string): string => `${provider}|${key}`

/**
 * Метка плитки - одна, самая важная: не работает в IDE, замечание, новое или изменилось.
 * Свежая карточка без замечаний - без метки.
 */
export const statusOf = (item: HarnessItem, t: TFunction): ItemStatus | null => {
  if (item.inactive) {
    return { tone: 'neutral', label: t(`harness.inactive.${item.inactive.reason}.short`) }
  }
  if (item.notes.length) return { tone: 'warning', label: t('harness.status.check') }
  if (item.freshness === 'new') return { tone: 'accent', label: t('harness.status.new') }
  if (item.freshness === 'changed') return { tone: 'info', label: t('harness.status.changed') }

  return null
}

/** Вес словами: «≈ 640» или «≈ 12.4k». */
export const tokensLabel = (tokens: number): string =>
  tokens < TOKENS_THOUSAND ? `≈ ${tokens}` : `≈ ${(tokens / TOKENS_THOUSAND).toFixed(1)}k`

/**
 * Когда срабатывает - коротко, для плитки и окна. Команду не повторяет: она уже стоит именем над
 * заголовком («/adr or by the model · adr» читалось одним именем дважды).
 */
export const triggerLabel = (trigger: HarnessTrigger, t: TFunction): string => {
  switch (trigger.type) {
    case 'always':
    case 'tools':
    case 'settings':
      return t(`harness.trigger.${trigger.type}`)
    case 'paths': {
      const globs = trigger.globs.slice(0, 2).join(', ')
      const more = trigger.globs.length - 2

      return more > 0
        ? t('harness.trigger.pathsMore', { globs, count: more })
        : t('harness.trigger.paths', { globs })
    }
    case 'folder':
      return t('harness.trigger.folder', { folder: trigger.folder })
    case 'event':
      return trigger.matcher
        ? t('harness.trigger.eventMatcher', { event: trigger.event, matcher: trigger.matcher })
        : t('harness.trigger.event', { event: trigger.event })
    case 'invoke':
      if (trigger.command && trigger.model) return t('harness.trigger.commandOrModel')
      if (trigger.command) return t('harness.trigger.command')

      return t(trigger.model ? 'harness.trigger.model' : 'harness.trigger.manual')
  }
}
