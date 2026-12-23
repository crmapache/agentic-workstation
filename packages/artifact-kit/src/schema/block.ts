import type { z } from 'zod'

/** Где блок бывает: сверху между плитками, внутри раздела или и там и там. */
export type Place = 'top' | 'inside' | 'any'

export interface BlockInfo<Shape extends z.ZodRawShape = z.ZodRawShape> {
  /** Когда его брать: одна строка для агента. */
  about: string
  shape: z.ZodObject<Shape, z.core.$strict>
  /** Пример - тот же, что в витрине: по нему же проверяется отрисовка. */
  example: unknown
  place: Place
  /** Группа справки. */
  group: Group
}

export type Group =
  'layout' | 'text' | 'numbers' | 'charts' | 'data' | 'plans' | 'media' | 'code' | 'live'
