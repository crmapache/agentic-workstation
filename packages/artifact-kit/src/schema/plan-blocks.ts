import { z } from 'zod'

import { day, line, tone, badge, label, heading, percent } from './fields.ts'

/** Планы: что за чем идёт. */
export const PLAN_BLOCKS = {
  steps: {
    group: 'plans',
    place: 'inside',
    about: 'Numbered steps as cards.',
    shape: z.strictObject({
      items: z
        .array(z.strictObject({ title: line(120), text: line(600) }))
        .min(2)
        .max(12),
    }),
    example: {
      items: [
        { title: 'Email', text: 'You type an address and get a letter with a six-digit code.' },
        { title: 'Code', text: 'It works for 10 minutes and only once.' },
      ],
    },
  },
  timeline: {
    group: 'plans',
    place: 'inside',
    about: 'Events in order: a time or a date on the left.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            time: label(24),
            title: line(120),
            text: line(600).optional(),
            badge: badge.optional(),
          }),
        )
        .min(1)
        .max(60),
    }),
    example: {
      items: [
        { time: '9:00 AM', title: 'Start', text: 'Time on the left, the line leads down.' },
        {
          time: '11:30 AM',
          title: 'Middle',
          text: 'A label can stand next to the name.',
          badge: { text: 'important', tone: 'warn' },
        },
      ],
    },
  },
  gantt: {
    group: 'plans',
    place: 'inside',
    about: 'A schedule on a scale of weeks: a row has start and end, or at for a milestone.',
    shape: z.strictObject({
      ...heading,
      from: day,
      to: day,
      today: day.optional(),
      rows: z
        .array(
          z.strictObject({
            name: label(60),
            start: day.optional(),
            end: day.optional(),
            at: day.optional(),
            done: percent.optional(),
            tone: tone.optional(),
          }),
        )
        .min(1)
        .max(30),
    }),
    example: {
      title: 'Account and artifacts',
      from: '2026-12-21',
      to: '2027-02-08',
      today: '2026-12-31',
      rows: [
        { name: 'Design', start: '2026-12-21', end: '2026-12-29', done: 100, tone: 'good' },
        { name: 'Accounts', start: '2026-12-28', end: '2027-01-11', done: 35 },
        { name: 'Release', at: '2027-02-05' },
      ],
    },
  },
  board: {
    group: 'plans',
    place: 'inside',
    about: 'Cards in columns: to do, in progress, done.',
    shape: z.strictObject({
      columns: z
        .array(
          z.strictObject({
            title: label(40),
            cards: z
              .array(
                z.strictObject({
                  title: line(200),
                  badge: badge.optional(),
                  who: label().optional(),
                }),
              )
              .max(30),
          }),
        )
        .min(2)
        .max(5),
    }),
    example: {
      columns: [
        { title: 'To do', cards: [{ title: 'Write the privacy page', who: 'Anna Reyes' }] },
        {
          title: 'In progress',
          cards: [
            {
              title: 'Sign in with a code',
              badge: { text: 'this week', tone: 'warn' },
              who: 'Lena Novak',
            },
          ],
        },
        {
          title: 'Done',
          cards: [{ title: 'Pick a style', badge: { text: 'shipped', tone: 'good' } }],
        },
      ],
    },
  },
  matrix: {
    group: 'plans',
    place: 'inside',
    about:
      'Where things stand by two measures, 0 to 100 each: effort and value. zones go left to right, top to bottom.',
    shape: z.strictObject({
      ...heading,
      x: z.tuple([label(24), label(24)]).describe('left end, right end'),
      y: z.tuple([label(24), label(24)]).describe('bottom end, top end'),
      zones: z.tuple([label(24), label(24), label(24), label(24)]),
      items: z
        .array(
          z.strictObject({ name: label(40), x: percent, y: percent, hot: z.boolean().optional() }),
        )
        .min(1)
        .max(20),
    }),
    example: {
      title: 'Effort and value',
      x: ['Easy', 'Hard'],
      y: ['Little value', 'Much value'],
      zones: ['Do now', 'Plan', 'When there is time', 'Skip'],
      items: [
        { name: 'Links in chat', x: 18, y: 84, hot: true },
        { name: 'Accounts', x: 74, y: 88 },
        { name: 'Own fonts', x: 82, y: 20 },
      ],
    },
  },
  month: {
    group: 'plans',
    place: 'inside',
    about: 'A calendar month with things on its days.',
    shape: z.strictObject({
      ...heading,
      month: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'a month like "2027-01"')
        .meta({ kind: '"2027-01"' }),
      today: z.number().int().min(1).max(31).optional(),
      events: z
        .array(
          z.strictObject({
            day: z.number().int().min(1).max(31),
            text: label(60),
            tone: tone.optional(),
          }),
        )
        .max(120),
    }),
    example: {
      title: 'January 2027',
      month: '2027-01',
      today: 6,
      events: [
        { day: 1, text: 'Holiday', tone: 'info' },
        { day: 15, text: 'Demo', tone: 'good' },
      ],
    },
  },
} as const
