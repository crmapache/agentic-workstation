import { release } from 'node:os'

import { screen } from 'electron'

import { IS_WINDOWS } from '../platform'
import { isOverlayInShots } from './capsule-capture'
import type { ComputerDesk } from './computer-desk'
import type { Display } from './computer-geometry'
import type { ComputerLivePort } from './computer-live'
import type { ComputerPointer } from './computer-pointer'
import { onGrab, grabForLive, listDisplays, orderedDisplays } from './computer-screen'

/** Дисплей, на котором работает рука: там её стрелка, а нет стрелки - курсор. */
const displayOf = (pointer: ComputerPointer): Display => {
  const at = pointer.shown()?.at ?? screen.getCursorScreenPoint()
  const { id } = screen.getDisplayNearestPoint({ x: Math.round(at.x), y: Math.round(at.y) })
  const display = listDisplays().find((one) => one.id === id) ?? orderedDisplays()[0]

  if (!display) throw new Error('У компьютера нет экрана')

  return display
}

/** Живая картинка экрана (ADR 0310) на настоящих столе, стрелке и захвате этой машины. */
export const screenLivePort = (
  desk: () => ComputerDesk,
  pointer: ComputerPointer,
): ComputerLivePort => ({
  holder: () => {
    const { holding, isActing } = desk()
    const view = desk().view()

    // Экран только просят (ADR 0322): показывать нечего, на нём работает человек.
    return holding !== null && view && !view.permit ? { key: holding, isActing } : null
  },
  pointer: () => pointer.shown(),
  display: () => displayOf(pointer),
  grab: isOverlayInShots(IS_WINDOWS, release()) ? null : grabForLive,
  onGrab,
})
