import {
  RING_LENGTH,
  PACE_HIGH_OVER,
  FILL_HIGH_PERCENT,
  PACE_FULL_PERCENT,
  PACE_HIGH_PERCENT,
  PACE_WARNING_OVER,
  FILL_DANGER_PERCENT,
  FILL_WARNING_PERCENT,
  LEVEL_DANGER_PERCENT,
  LEVEL_WARNING_PERCENT,
} from './RingMeter.constants'
import type { GaugeStep } from './RingMeter.types'

/** Сдвиг штриха окружности, при котором видна доля percent: 0 - пусто, 100 - круг. */
export const ringOffset = (percent: number): number =>
  RING_LENGTH * (1 - Math.min(100, Math.max(0, percent)) / 100)

/** Ступени лестницы по порядку: в запасе, быстрее нормы, заметно быстрее, тревога. */
const STEPS: readonly GaugeStep[] = ['success', 'warning', 'high', 'danger']

const stepAt = (index: number): GaugeStep => STEPS[index] ?? 'success'

/** Ступень по обгону ровного темпа, в процентах окна: не обогнал - в запасе. */
export const overTone = (over: number): GaugeStep =>
  stepAt(over <= 0 ? 0 : over <= PACE_WARNING_OVER ? 1 : over <= PACE_HIGH_OVER ? 2 : 3)

/**
 * Ступень окна лимита по темпу, а не по голому проценту (как в ACC): 51% недели в её последний
 * день не страшен, а в первый - тревожен. Расход сравнивается с линией ровного темпа до сброса;
 * у самого предела тревога в любом случае. Длина окна не известна (windowMs null), сброс не
 * назван или прошёл - только предел. Одна функция у окна IDE и телефона: своя копия на
 * телефоне считала по проценту и красила 48% недели на второй день зелёным.
 */
export const paceTone = (
  percent: number,
  resetsAt: number | null,
  windowMs: number | null,
  now: number,
): GaugeStep => {
  const ceiling = percent >= PACE_FULL_PERCENT ? 3 : percent >= PACE_HIGH_PERCENT ? 2 : 0

  if (windowMs === null || resetsAt === null || resetsAt <= now) return stepAt(ceiling)

  const elapsed = Math.min(1, Math.max(0, (now - (resetsAt - windowMs)) / windowMs))

  return stepAt(Math.max(STEPS.indexOf(overTone(percent - elapsed * 100)), ceiling))
}

/** Ступень заполненности без темпа - контекст разговора: половина, 70 и 85 процентов. */
export const fillTone = (percent: number): GaugeStep => {
  if (percent >= FILL_DANGER_PERCENT) return 'danger'
  if (percent >= FILL_HIGH_PERCENT) return 'high'
  if (percent >= FILL_WARNING_PERCENT) return 'warning'

  return 'success'
}

/**
 * Ступень полосы лимита на экране аккаунтов: уровень от сервера (warning, critical), а если он
 * молчит - по проценту. Темпа здесь нет: полоса рядом со сроком сброса говорит сама.
 */
export const levelTone = (percent: number, level: string): GaugeStep => {
  if (level === 'critical' || percent >= LEVEL_DANGER_PERCENT) return 'danger'
  if (level === 'warning' || percent >= LEVEL_WARNING_PERCENT) return 'warning'

  return 'success'
}
