import type { LucideIcon } from 'lucide-react'

import type { LogoTone } from '../IconPlaque/IconPlaque.types'

/** Элемент рисунка логотипа: тег SVG и его атрибуты, на сетке lucide 24 на 24. */
export type ServiceIconNode = [tag: string, attributes: Record<string, string | number>]

/** Логотип сервиса: рисунок линиями и опознавательный тон плашки; чёрно-белый бренд - neutral. */
export type ServiceIconArt = { tone: LogoTone | 'neutral'; nodes: ServiceIconNode[] }

/** Набор логотипов по id сервиса (scripts/generate-service-icons.mjs). */
export type ServiceIconSet = Record<string, ServiceIconArt>

/** Логотип, готовый к плашке: значок, как у lucide, и его тон. */
export type ServiceLook = { icon: LucideIcon; tone: ServiceIconArt['tone'] }
