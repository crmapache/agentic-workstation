/**
 * Значения записей заданий с диска и из окна: строка с потолком, конечное число, целое в пределах.
 * Чужое и битое - значением по умолчанию, а не отказом всей записи. Общие для разбора задания,
 * его ритма и прогона.
 */

export const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : ''

export const number = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  Math.min(max, Math.max(min, Math.round(number(value, fallback))))
