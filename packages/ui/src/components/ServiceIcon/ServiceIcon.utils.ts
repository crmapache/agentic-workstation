import { createLucideIcon } from 'lucide-react'

import { SERVICE_ICON_SET } from './service-icon-set.generated'
import type { ServiceLook } from './ServiceIcon.types'

const looks = new Map<string, ServiceLook>()

/**
 * Логотип сервиса по id (ADR 0254); нет такого - null. Это обычный значок lucide, а не свой
 * компонент: нарисован на той же сетке теми же линиями, поэтому встаёт в IconPlaque, Tile, Modal
 * и поле выбора как любой другой, с тем же размером и толщиной. Собирается один раз: новый
 * компонент на каждой отрисовке React монтировал бы заново.
 */
export const serviceLook = (id: string): ServiceLook | null => {
  const cached = looks.get(id)

  if (cached) return cached

  const art = Object.hasOwn(SERVICE_ICON_SET, id) ? SERVICE_ICON_SET[id] : undefined

  if (!art) return null

  const nodes = art.nodes.map(([tag, attributes], index): [string, Record<string, unknown>] => [
    tag,
    { ...attributes, key: String(index) },
  ])
  const look: ServiceLook = { icon: createLucideIcon(`service-${id}`, nodes), tone: art.tone }

  looks.set(id, look)

  return look
}

/** Все логотипы набора - для витрины и сверки со списком сервисов. */
export const serviceIconIds = (): string[] => Object.keys(SERVICE_ICON_SET)
