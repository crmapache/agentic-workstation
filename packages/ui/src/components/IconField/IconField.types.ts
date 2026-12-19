import type { LucideIcon } from 'lucide-react'

import type { PlaqueTone } from '../IconPlaque/IconPlaque.types'

/** Значок на выбор: глиф набора или lucide, тон плашки и имя, которым его называют. */
export type IconOption = {
  value: string
  label: string
  icon: LucideIcon
  tone?: PlaqueTone | undefined
  /** Ещё слова поиска, кроме имени: «aws» у Amazon Web Services. */
  keywords?: readonly string[] | undefined
}

/** Группа значков сетки под своим заголовком. */
export type IconGroup = { title: string; options: readonly IconOption[] }

/** «Подобрать самому»: первой строкой над сеткой - какой значок тогда встанет и почему. */
export type AutoIcon = {
  label: string
  description: string
  icon: LucideIcon
  tone?: PlaqueTone | undefined
}

export type IconFieldProps = {
  /** Подпись над полем: «Icon». */
  label: string
  /** Выбранный значок; null - подбирается сам (auto). */
  value: string | null
  auto: AutoIcon
  groups: readonly IconGroup[]
  /** Подпись и подсказка поля поиска в панели. */
  searchLabel: string
  /** Что написать, когда поиск ничего не нашёл. */
  emptyLabel: string
  onPick: (value: string | null) => void
}

/** Панель с поиском и сеткой - содержимое открытого поля. */
export type IconGridProps = Omit<IconFieldProps, 'label'> & { label: string }

/** Ячейка сетки: значок в плашке, имя - строкой под сеткой и скринридеру. */
export type IconCellProps = {
  id: string
  option: IconOption
  /** Под мышью или стрелками. */
  active: boolean
  /** Стоит сейчас. */
  chosen: boolean
  onSelect: () => void
  onActivate: () => void
}
