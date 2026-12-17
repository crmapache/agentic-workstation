import type { SpinnerTone } from '@agentic-workstation/ui/Spinner.types'

import type { RoadMood } from '../ScenarioRoadmap/ScenarioRoadmap.types'

/** Галочка и крестик в кружке остановки - мельче подписи, кружок ростом с маленький контрол. */
export const STOP_ICON_SIZE = 10

/** Галочка и крестик - жирнее обычного значка: в кружке 18 px тонкая линия теряется. */
export const STOP_ICON_STROKE = 2.5

/**
 * Тон кольца работы у текущей остановки - тот же, что у полосы этапа: работает сам - жёлтым,
 * ждёт человека - оранжевым. Пауза и конец стоят на месте: кольца нет.
 */
export const RING_TONES: Partial<Record<RoadMood, SpinnerTone>> = {
  working: 'warning',
  asking: 'accent',
}
