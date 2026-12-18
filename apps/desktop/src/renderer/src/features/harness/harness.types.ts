import type { HarnessItem, HarnessKind } from '@shared/harness'

/** Как разложен вид: уровнями от общего к частному или видами (все скиллы разом). */
export type HarnessGrouping = 'level' | 'kind'

/**
 * Группа плиток внутри раздела: вид внутри уровня или уровень внутри вида, с подписью. key -
 * путь от раздела («level:user/kind:skill»): по нему IDE помнит, раскрыта ли группа. kind - вид
 * группы (значок в её строке); у группы-уровня - null.
 */
export type ItemGroup = {
  key: string
  kind: HarnessKind | null
  title: string
  items: HarnessItem[]
}

/**
 * Раздел вида: уровень или вид, его плитки группами и вес в контексте с первого сообщения. key -
 * ось и значение («level:user», «kind:plugin»): уровень и вид с одним именем (plugin) не путаются.
 */
export type ItemSection = {
  key: string
  title: string
  count: number
  tokens: number
  groups: ItemGroup[]
}

/** Метка плитки: тон и подпись. */
export type ItemStatus = {
  tone: 'neutral' | 'accent' | 'warning' | 'info'
  label: string
}
