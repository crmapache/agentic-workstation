import { z } from 'zod'

import { cats, step, series } from './axes.ts'
import { day, label, shown, amount, heading } from './fields.ts'

/** Графики по порядку: время, дни, расстояние. Шаг оси кит выбирает сам. */
export const TIME_BLOCKS = {
  lines: {
    group: 'charts',
    place: 'inside',
    about: 'A value over time, up to three lines. target draws a dashed line of the plan.',
    shape: z.strictObject({
      ...heading,
      ...shown,
      cats,
      series: series(3),
      min: amount.optional(),
      step,
      target: z.strictObject({ name: label(40), value: amount }).optional(),
    }),
    example: {
      title: 'Runs a day',
      cats: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
      target: { name: 'plan', value: 35 },
      series: [
        { name: 'Claude', values: [12, 18, 22, 31, 38, 41] },
        { name: 'Codex', values: [4, 6, 5, 11, 14, 22] },
      ],
    },
  },
  areas: {
    group: 'charts',
    place: 'inside',
    about: 'What a total was made of over time, up to four layers.',
    shape: z.strictObject({ ...heading, ...shown, cats, series: series(4), step }),
    example: {
      title: 'What the hours were made of',
      unit: ' h',
      cats: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
      series: [
        { name: 'Code', values: [9, 12, 14, 17, 19, 22] },
        { name: 'Tests', values: [4, 5, 7, 8, 9, 12] },
      ],
    },
  },
  columns: {
    group: 'charts',
    place: 'inside',
    about:
      'Columns in order: stacked by default, grouped: true side by side, tight: true for a distribution.',
    shape: z.strictObject({
      ...heading,
      unit: shown.unit,
      cats: z.array(label(40)).min(1).max(40),
      series: series(4),
      step,
      grouped: z.boolean().optional(),
      tight: z.boolean().optional(),
    }),
    example: {
      title: 'Runs by day',
      note: 'total on top',
      cats: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      series: [
        { name: 'Claude Code', values: [38, 44, 51, 29, 47] },
        { name: 'Codex', values: [12, 9, 14, 16, 11] },
      ],
    },
  },
  heat: {
    group: 'charts',
    place: 'inside',
    about: 'A grid of one value: rows by columns, stronger color means more.',
    shape: z.strictObject({
      ...heading,
      name: label(40).describe('what is counted: "Runs"'),
      rows: z.array(label(24)).min(1).max(24),
      cols: z.array(label(24)).min(2).max(31),
      values: z.array(z.array(amount.min(0))).describe('one list per row'),
    }),
    example: {
      title: 'Runs by hour',
      name: 'Runs',
      rows: ['Mon', 'Tue', 'Wed'],
      cols: ['9 AM', '10 AM', '11 AM', '12 PM'],
      values: [
        [2, 5, 9, 4],
        [1, 6, 8, 3],
        [0, 3, 7, 5],
      ],
    },
  },
  year: {
    group: 'charts',
    place: 'inside',
    about: 'One value a day over months: rhythm and gaps.',
    shape: z.strictObject({
      ...heading,
      name: label(40).describe('what is counted: "Cards"'),
      start: day.describe('the day of the first value'),
      values: z.array(amount.min(0)).min(28).max(372),
    }),
    example: {
      title: 'Cards closed in January',
      name: 'Cards',
      start: '2026-01-01',
      values: Array.from({ length: 31 }, (_, i) => (i * 7) % 9),
    },
  },
  profile: {
    group: 'charts',
    place: 'inside',
    about: 'One smooth line over distance, like height along a route. Named points get a label.',
    shape: z.strictObject({
      ...heading,
      unit: shown.unit,
      along: z.strictObject({ name: label(40), unit: shown.unit }).optional(),
      name: label(40).optional(),
      points: z
        .array(z.strictObject({ x: amount, y: amount.min(0), name: label(24).optional() }))
        .min(2)
        .max(200),
    }),
    example: {
      title: 'Height along the way',
      name: 'Height',
      unit: ' m',
      along: { name: 'From the start', unit: ' km' },
      points: [
        { x: 0, y: 1170, name: 'Start' },
        { x: 38, y: 760 },
        { x: 74, y: 1260, name: 'Pass' },
        { x: 130, y: 250, name: 'Finish' },
      ],
    },
  },
} as const
