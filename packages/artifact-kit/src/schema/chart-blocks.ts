import { z } from 'zod'

import { axis, step, series } from './axes.ts'
import { label, shown, amount, heading } from './fields.ts'

/** Графики без времени: сравнить, расставить, показать доли и потоки. */
const rows = <Shape extends z.ZodRawShape>(shape: Shape, min = 1, max = 24) =>
  z
    .array(z.strictObject({ label: label(), ...shape }))
    .min(min)
    .max(max)

export const CHART_BLOCKS = {
  bars: {
    group: 'charts',
    place: 'inside',
    about: 'Compare by size, best sorted. Values below zero grow to the left.',
    shape: z.strictObject({
      ...heading,
      ...shown,
      items: rows({ value: amount, hint: label(40).optional() }),
    }),
    example: {
      title: 'Time by project',
      unit: ' h',
      items: [
        { label: 'agentic-workstation', value: 17.4 },
        { label: 'callmate', value: 8.1 },
        { label: 'arena', value: 6.9 },
      ],
    },
  },
  change: {
    group: 'charts',
    place: 'inside',
    about: 'Before and after for every row: two dots and the way between them.',
    shape: z.strictObject({
      ...heading,
      unit: shown.unit,
      names: z.tuple([label(24), label(24)]).optional(),
      items: rows({ from: amount.min(0), to: amount.min(0) }),
    }),
    example: {
      title: 'How long a screen opens',
      unit: ' ms',
      items: [
        { label: 'Chat', from: 2100, to: 90 },
        { label: 'Tracker', from: 860, to: 240 },
      ],
    },
  },
  shares: {
    group: 'charts',
    place: 'inside',
    about: 'Parts in percent for every row, when the parts matter and the size does not.',
    shape: z.strictObject({
      ...heading,
      parts: z.array(label()).min(2).max(4),
      items: rows({ values: z.array(amount.min(0)) }),
    }),
    example: {
      title: 'What people think of the change',
      parts: ['Like it', 'No opinion', 'Miss the old one'],
      items: [
        { label: 'New list', values: [68, 21, 11] },
        { label: 'Search', values: [54, 33, 13] },
      ],
    },
  },
  funnel: {
    group: 'charts',
    place: 'inside',
    about: 'How many made it to each step.',
    shape: z.strictObject({ ...heading, items: rows({ value: amount.min(0) }, 2, 10) }),
    example: {
      title: 'From visit to daily use',
      items: [
        { label: 'Opened the site', value: 4200 },
        { label: 'Downloaded', value: 1680 },
        { label: 'First run', value: 1310 },
      ],
    },
  },
  dots: {
    group: 'charts',
    place: 'inside',
    about:
      'How two values relate. With size on every point it becomes a bubble chart (name the size).',
    shape: z.strictObject({
      ...heading,
      x: axis,
      y: axis,
      size: z.strictObject({ name: label(40), ...shown }).optional(),
      groups: z.array(label()).max(3).optional(),
      points: z
        .array(
          z.strictObject({
            name: label(),
            x: amount,
            y: amount,
            size: amount.positive().optional(),
            group: z.number().int().min(0).max(2).optional().describe('index in groups'),
          }),
        )
        .min(1)
        .max(300),
    }),
    example: {
      title: 'Projects by effort and value',
      x: { name: 'Weeks', min: 0, max: 12 },
      y: { name: 'Value', min: 0, max: 10 },
      size: { name: 'People' },
      points: [
        { name: 'Accounts', x: 4, y: 8.2, size: 3 },
        { name: 'Artifacts', x: 7.5, y: 7.1, size: 6 },
        { name: 'Search', x: 2, y: 5.4, size: 1 },
      ],
    },
  },
  radar: {
    group: 'charts',
    place: 'inside',
    about: 'A profile over 3 to 8 measures, one or two shapes.',
    shape: z.strictObject({
      ...heading,
      axes: z.array(label(24)).min(3).max(8),
      series: series(2),
      max: amount.positive().optional().describe('10 by default'),
    }),
    example: {
      title: 'Two providers side by side',
      axes: ['Speed', 'Code', 'Text', 'Search', 'Price', 'Limits'],
      series: [
        { name: 'Claude', values: [7, 9, 9, 7, 5, 6] },
        { name: 'Codex', values: [8, 8, 6, 6, 8, 9] },
      ],
    },
  },
  flows: {
    group: 'charts',
    place: 'inside',
    about: 'Where an amount goes: from the left side to the right side.',
    shape: z.strictObject({
      ...heading,
      unit: shown.unit,
      links: z
        .array(z.strictObject({ from: label(40), to: label(40), value: amount.positive() }))
        .min(1)
        .max(30),
    }),
    example: {
      title: 'Who does what',
      unit: ' h',
      links: [
        { from: 'Claude', to: 'Code', value: 21 },
        { from: 'Claude', to: 'Tests', value: 9 },
        { from: 'Codex', to: 'Tests', value: 11 },
      ],
    },
  },
  waterfall: {
    group: 'charts',
    place: 'inside',
    about: 'How one number became another; total: true for the first and the last column.',
    shape: z.strictObject({
      ...heading,
      ...shown,
      step,
      items: rows({ value: amount, total: z.boolean().optional() }, 2, 14),
    }),
    example: {
      title: 'Where the money went',
      prefix: '$',
      items: [
        { label: 'Budget', value: 200, total: true },
        { label: 'Models', value: -62 },
        { label: 'Refund', value: 18 },
        { label: 'Left', value: 156, total: true },
      ],
    },
  },
  treemap: {
    group: 'charts',
    place: 'inside',
    about: 'Many parts of very different size.',
    shape: z.strictObject({
      ...heading,
      unit: shown.unit,
      items: rows({ value: amount.positive() }, 2, 30),
    }),
    example: {
      title: 'What takes space',
      unit: ' MB',
      items: [
        { label: 'Artifacts', value: 182 },
        { label: 'Videos', value: 121 },
        { label: 'Screenshots', value: 74 },
        { label: 'Voice notes', value: 38 },
      ],
    },
  },
} as const
