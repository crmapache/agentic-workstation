import type { TFunction } from 'i18next'

import { viewsOfGroup } from '../views/view-group'
import type { ViewDescriptor } from '../views/views.types'
import type { BarButtonModel, BarButtonGroups, ActivityBarProps } from './ActivityBar.types'

/**
 * Кнопки полосы одной формой: виды - с числом того, что ждёт человека, или, когда его нет,
 * точкой и светом зова; действия низа - как есть, с точкой, если она у них есть (шестерёнка).
 * Виды стоят в своей группе (редкие прижаты к низу), действия - в самом низу, под ними. Горит
 * показанный вид, а показанный не светит зовом: свет тогда на его собственных вкладках.
 */
export const barButtons = <ViewId extends string>(
  {
    views,
    activeViewId,
    isPanelOpen,
    footer,
    badges,
    marks,
    calls,
    offs,
    onSelect,
  }: ActivityBarProps<ViewId>,
  t: TFunction,
): BarButtonGroups => {
  const viewButton = (view: ViewDescriptor<ViewId>): BarButtonModel => {
    const name = t(view.labelKey)
    const count: number = badges?.[view.id] ?? 0
    const mark = count > 0 ? undefined : marks?.[view.id]
    const isShown = isPanelOpen && view.id === activeViewId
    const call = isShown ? undefined : calls?.[view.id]
    const off = offs?.[view.id]

    return {
      id: view.id,
      icon: view.icon,
      name,
      label:
        count > 0
          ? t('activityBar.waiting', { label: name, count })
          : (off ?? call?.label ?? mark?.label ?? name),
      active: isShown,
      count,
      mark,
      // Свет стоит в кнопке всегда, когда полоса его знает: гаснет плавно, а не пропадает.
      call: calls ? (call?.tone ?? null) : undefined,
      callSince: call?.at,
      isOff: off !== undefined,
      onClick: () => onSelect(view.id),
    }
  }

  return {
    top: viewsOfGroup(views, 'top').map(viewButton),
    bottom: [
      ...viewsOfGroup(views, 'bottom').map(viewButton),
      ...(footer ?? []).map((action) => ({
        id: action.id,
        icon: action.icon,
        name: action.name,
        label: action.mark?.label ?? action.hint ?? action.name,
        active: action.active,
        count: 0,
        mark: action.mark,
        onClick: action.onClick,
      })),
    ],
  }
}
