import type { HarnessItem } from '@shared/harness'

/** Как разложен вид: уровнями от общего к частному или видами (все скиллы разом). */
export type HarnessGrouping = 'level' | 'kind'

/** Группа плиток внутри раздела: вид внутри уровня или уровень внутри вида, с подписью. */
export type ItemGroup = { key: string; title: string; items: HarnessItem[] }

/** Раздел вида: уровень или вид, его плитки группами и вес в контексте с первого сообщения. */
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
