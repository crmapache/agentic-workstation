import { z } from 'zod'

import { line, tone, label, shown, amount, heading, percent } from './fields.ts'

/** Числа без осей: крупные значения, цели, доли. */
const segment = z.strictObject({ label: label(), value: amount.min(0) })

export const NUMBER_BLOCKS = {
  stats: {
    group: 'numbers',
    place: 'top',
    about:
      'Up to four big numbers in a row, right under the page title. The first one is the main.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            label: line(60),
            value: z.union([amount, z.string().min(1).max(12)]),
            unit: z.string().max(12).optional(),
            note: line(80).optional().describe('compared to what'),
            tone: tone.optional().describe('good or bad news, colors the note'),
            dir: z.enum(['up', 'down']).optional(),
            trend: z.array(amount).min(2).max(60).optional(),
          }),
        )
        .min(1)
        .max(8),
    }),
    example: {
      items: [
        {
          label: 'Runs',
          value: 1284,
          note: '12% more',
          tone: 'good',
          dir: 'up',
          trend: [12, 14, 13, 17, 16, 19, 22, 21, 26],
        },
        {
          label: 'Agent time',
          value: 6.4,
          unit: 'h',
          note: 'was 8.1 h',
          tone: 'good',
          dir: 'down',
        },
        { label: 'Revenue', value: '$4.2M', note: '6% less', tone: 'bad', dir: 'down' },
        { label: 'Tests passed', value: 92, unit: '%', note: 'about the same' },
      ],
    },
  },
  rings: {
    group: 'numbers',
    place: 'inside',
    about: 'Progress in percent, one ring per thing.',
    shape: z.strictObject({
      ...heading,
      items: z
        .array(z.strictObject({ label: label(), value: percent, hint: label().optional() }))
        .min(1)
        .max(6),
    }),
    example: {
      title: 'Checks passed',
      items: [
        { label: 'Desktop', value: 94 },
        { label: 'Phone', value: 71 },
        { label: 'Windows', value: 38 },
      ],
    },
  },
  goals: {
    group: 'numbers',
    place: 'inside',
    about: 'Done against planned; the mark on each bar is the goal.',
    shape: z.strictObject({
      ...heading,
      unit: shown.unit,
      items: z
        .array(z.strictObject({ label: label(), value: amount.min(0), target: amount.positive() }))
        .min(1)
        .max(12),
    }),
    example: {
      title: 'December',
      note: 'the mark is the goal',
      items: [
        { label: 'Cards closed', value: 27, target: 24 },
        { label: 'Hours in focus', value: 31, target: 40 },
      ],
    },
  },
  share: {
    group: 'numbers',
    place: 'inside',
    about: 'Parts of one whole on a bar, up to four; rest: true is the empty remainder.',
    shape: z.strictObject({
      ...heading,
      ...shown,
      segments: z
        .array(segment.extend({ rest: z.boolean().optional() }))
        .min(2)
        .max(4),
    }),
    example: {
      title: '41 hours of work',
      unit: '%',
      segments: [
        { label: 'Editing code', value: 46 },
        { label: 'Tests and checks', value: 27 },
        { label: 'Reading', value: 19 },
        { label: 'Waiting', value: 8 },
      ],
    },
  },
  donut: {
    group: 'numbers',
    place: 'inside',
    about: 'One whole split into up to four parts, with the total in the middle.',
    shape: z.strictObject({
      ...heading,
      ...shown,
      segments: z.array(segment).min(2).max(4),
      center: z.strictObject({ value: label(12), label: label(24) }).optional(),
    }),
    example: {
      title: 'Monthly spending',
      prefix: '$',
      segments: [
        { label: 'Models', value: 62 },
        { label: 'Servers', value: 31 },
        { label: 'Voice', value: 17 },
        { label: 'Storage', value: 8 },
      ],
    },
  },
} as const
