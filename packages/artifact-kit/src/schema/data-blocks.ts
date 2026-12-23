import { z } from 'zod'

import { cell, line, link, tone, badge, label, amount, iconName } from './fields.ts'

/** Таблицы и списки: факты, люди, варианты, оценки. */
export const DATA_BLOCKS = {
  table: {
    group: 'data',
    place: 'inside',
    about:
      'Rows and columns. A cell is a string, a number, true/false, {badge, tone}, {meter: 0-100} or {trend: [numbers]}. Columns of numbers line up by themselves. sort: true lets the reader sort, filter adds a search field.',
    shape: z.strictObject({
      caption: line(200).optional(),
      head: z.array(z.string().max(80)).min(1).max(12),
      rows: z.array(z.array(cell)).min(1).max(500),
      total: z.array(cell).optional(),
      sort: z.boolean().optional(),
      filter: label(60).optional().describe('placeholder of the search field'),
    }),
    example: {
      head: ['Project', 'Runs', 'Hours', 'Trend', 'No errors', ''],
      sort: true,
      filter: 'Find a project',
      rows: [
        [
          'agentic-workstation',
          118,
          17.4,
          { trend: [6, 9, 8, 13, 15, 18, 22] },
          { meter: 94 },
          { badge: 'ahead', tone: 'good' },
        ],
        [
          'arena',
          52,
          6.9,
          { trend: [4, 8, 6, 9, 12, 9, 10] },
          { meter: 88 },
          { badge: 'many retries', tone: 'warn' },
        ],
        ['typist', 31, 3.6, { trend: [9, 8, 8, 6, 5, 4, 4] }, { meter: 97 }, ''],
      ],
      total: ['Total', 201, 27.9, '', '', ''],
    },
  },
  features: {
    group: 'data',
    place: 'inside',
    about: 'Who can do what: a row per feature, a column per option, best highlights one column.',
    shape: z.strictObject({
      head: z.array(label(40)).min(1).max(6),
      best: z.number().int().min(0).optional().describe('index in head'),
      rows: z
        .array(
          z.strictObject({ name: line(200), cells: z.array(z.union([z.boolean(), line(80)])) }),
        )
        .min(1)
        .max(60),
    }),
    example: {
      head: ['Laptop', 'Phone', 'Browser'],
      best: 0,
      rows: [
        { name: 'Read a page', cells: [true, true, true] },
        { name: 'Files up to', cells: ['50 MB', '50 MB', '10 MB'] },
        { name: 'Works offline', cells: [true, false, false] },
      ],
    },
  },
  facts: {
    group: 'data',
    place: 'inside',
    about: 'Short facts as name and value: owner, due date, budget.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            name: label(40),
            value: line(160),
            icon: iconName.optional(),
            tone: tone.optional().describe('shows the value as a badge'),
          }),
        )
        .min(2)
        .max(12),
    }),
    example: {
      items: [
        { name: 'Owner', value: 'Anna Reyes', icon: 'star' },
        { name: 'Due', value: 'January 15', icon: 'calendar' },
        { name: 'Status', value: 'on track', tone: 'good', icon: 'flag' },
        { name: 'Budget', value: '$12,000', icon: 'database' },
      ],
    },
  },
  people: {
    group: 'data',
    place: 'inside',
    about: 'People with a role and, if needed, a badge.',
    shape: z.strictObject({
      items: z
        .array(z.strictObject({ name: label(), role: label(120), badge: badge.optional() }))
        .min(1)
        .max(40),
    }),
    example: {
      items: [
        { name: 'Anna Reyes', role: 'Product lead', badge: { text: 'approved', tone: 'good' } },
        { name: 'Marco Bianchi', role: 'Backend' },
      ],
    },
  },
  rating: {
    group: 'data',
    place: 'inside',
    about: 'Scores as filled marks, out of 5 unless of says otherwise.',
    shape: z.strictObject({
      of: z.number().int().min(3).max(10).optional(),
      items: z
        .array(z.strictObject({ label: label(), value: amount.min(0).max(10) }))
        .min(1)
        .max(20),
    }),
    example: {
      items: [
        { label: 'Easy to read', value: 4.5 },
        { label: 'Price', value: 2 },
      ],
    },
  },
  ranks: {
    group: 'data',
    place: 'inside',
    about: 'What happens most often: a list with a number and a bar.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({ label: line(160), value: amount.min(0), note: line(200).optional() }),
        )
        .min(1)
        .max(30),
    }),
    example: {
      items: [
        { label: 'Waited for permission', value: 14, note: 'mostly to run tests' },
        { label: 'Hit the limit', value: 9 },
      ],
    },
  },
  proscons: {
    group: 'data',
    place: 'inside',
    about: 'For and against one decision.',
    shape: z.strictObject({
      pros: z.array(line(300)).min(1).max(12),
      cons: z.array(line(300)).min(1).max(12),
    }),
    example: {
      pros: ['One place to change', 'Already used in other projects'],
      cons: ['A week of work'],
    },
  },
  options: {
    group: 'data',
    place: 'inside',
    about: 'Two to four options side by side with their points.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            title: line(80),
            icon: iconName.optional(),
            tag: label(30).optional(),
            tone: tone.optional(),
            points: z.array(line(300)).min(1).max(10),
          }),
        )
        .min(2)
        .max(4),
    }),
    example: {
      items: [
        {
          title: 'Fast',
          icon: 'sparkles',
          tag: 'our pick',
          tone: 'good',
          points: ['Ready today', 'Only one place changes'],
        },
        {
          title: 'Safe',
          icon: 'shield-check',
          tag: 'backup',
          tone: 'info',
          points: ['Takes a week longer', 'Needs one more server'],
        },
      ],
    },
  },
  plans: {
    group: 'data',
    place: 'inside',
    about: 'Prices or packages; best marks one of them.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            name: label(40),
            price: label(16),
            per: label(24).optional(),
            text: line(200),
            points: z.array(line(200)).min(1).max(12),
            best: label(24).optional(),
            action: z.strictObject({ text: label(40), link }).optional(),
          }),
        )
        .min(1)
        .max(4),
    }),
    example: {
      items: [
        {
          name: 'Solo',
          price: '$0',
          text: 'For one person.',
          points: ['500 MB of space', 'Private pages'],
        },
        {
          name: 'Desk',
          price: '$8',
          per: 'a month',
          best: 'popular',
          text: 'All your computers.',
          points: ['50 GB of space', 'Public pages'],
        },
      ],
    },
  },
} as const
