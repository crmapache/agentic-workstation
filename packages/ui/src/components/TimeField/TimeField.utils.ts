import { DAY_MINUTES } from './TimeField.constants'

/** Число двумя цифрами: 9 → «09». */
export const pad2 = (value: number): string => String(value).padStart(2, '0')

/** Минуты списка с шагом; значение не на шаге (09:07 из файла) тоже в списке - его видно выбранным. */
export const minutesOf = (step: number, current: number): number[] => {
  const safe = Math.min(Math.max(Math.round(step), 1), 30)
  const list = Array.from({ length: Math.ceil(60 / safe) }, (_, index) => index * safe)

  return list.includes(current) ? list : [...list, current].sort((left, right) => left - right)
}

/** Минуты от полуночи в пределах суток: значение с диска могло выйти за них, поле не покажет «24». */
export const clampDay = (at: number): number =>
  Math.min(Math.max(Math.round(at), 0), DAY_MINUTES - 1)

/** Тот же час с другими минутами и наоборот - минуты от полуночи. */
export const withHour = (at: number, hour: number): number => hour * 60 + (clampDay(at) % 60)

export const withMinute = (at: number, minute: number): number =>
  Math.floor(clampDay(at) / 60) * 60 + minute

/** Час на 12-часовом циферблате: 0 → 12, 13 → 1. */
export const dialHour = (hour: number): number => hour % 12 || 12

/** Час суток из часа циферблата и половины дня: 12 AM - полночь, 12 PM - полдень. */
export const dayHour = (dial: number, isPm: boolean): number => (dial % 12) + (isPm ? 12 : 0)
