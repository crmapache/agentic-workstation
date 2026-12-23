import { z } from 'zod'

import { line, link, label, iconName } from './fields.ts'

/** Раскладка страницы и то, что читатель нажимает. Вложенные блоки проверяет check.ts, обходом. */
export const nested = z.array(z.unknown()).min(1).max(60).meta({ kind: 'Block[]' })

export const LAYOUT_BLOCKS = {
  section: {
    group: 'layout',
    place: 'top',
    about:
      'A tile with a title and blocks inside; most of the page is made of them. span: full (default), half + half, or main + side in one row.',
    shape: z.strictObject({
      title: line(140),
      span: z.enum(['full', 'half', 'main', 'side']).optional(),
      id: z
        .string()
        .regex(/^[a-z][\w-]{0,40}$/)
        .optional()
        .describe('to link here: [text](#id)'),
      blocks: nested,
    }),
    example: {
      title: 'How the week went',
      span: 'half',
      blocks: [{ type: 'text', text: 'Wednesday was the busiest day.' }],
    },
  },
  group: {
    group: 'layout',
    place: 'top',
    about: 'A heading over the sections that follow. Three or more of them give the page a menu.',
    shape: z.strictObject({ title: line(80), text: line(300).optional() }),
    example: { title: 'Numbers', text: 'One value, a goal, a share.' },
  },
  summary: {
    group: 'layout',
    place: 'top',
    about:
      'What to take away if the reader stops here. Two to five lines at the top of a long page.',
    shape: z.strictObject({ title: line(60).optional(), items: z.array(line(300)).min(1).max(7) }),
    example: {
      items: ['Waiting fell from 13% to 8%', 'Three projects may run tests without asking'],
    },
  },
  pair: {
    group: 'layout',
    place: 'inside',
    about: 'Blocks side by side inside one section, two in a row.',
    shape: z.strictObject({ blocks: nested }),
    example: {
      blocks: [
        { type: 'callout', tone: 'info', title: 'Note', text: 'Good to know.' },
        {
          type: 'callout',
          tone: 'good',
          title: 'It worked',
          text: 'The result all of this was for.',
        },
      ],
    },
  },
} as const

export const LIVE_BLOCKS = {
  tabs: {
    group: 'live',
    place: 'inside',
    about: 'Several views of the same thing in one place, two to five.',
    shape: z.strictObject({
      items: z
        .array(z.strictObject({ name: label(24), blocks: nested }))
        .min(2)
        .max(5),
    }),
    example: {
      items: [
        { name: 'Summary', blocks: [{ type: 'text', text: 'One place for several views.' }] },
        {
          name: 'Next',
          blocks: [{ type: 'checks', items: [{ text: 'Pick a shelf', done: true }] }],
        },
      ],
    },
  },
  faq: {
    group: 'live',
    place: 'inside',
    about: 'Questions that open on click, the first one is open.',
    shape: z.strictObject({
      items: z
        .array(z.strictObject({ question: line(200), answer: line(1500) }))
        .min(1)
        .max(40),
    }),
    example: {
      items: [
        { question: 'Does a guest need an account?', answer: 'No. A guest types a name once.' },
        { question: 'Can I make a page private again?', answer: 'Yes, the link stops opening.' },
      ],
    },
  },
  buttons: {
    group: 'live',
    place: 'inside',
    about: 'Links as buttons; main: true for the one that matters.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            text: label(40),
            link,
            main: z.boolean().optional(),
            icon: iconName.optional(),
          }),
        )
        .min(1)
        .max(5),
    }),
    example: {
      items: [
        { text: 'Open the board', link: 'https://example.com', main: true, icon: 'arrow-up-right' },
        { text: 'Download', link: 'https://example.com/file', icon: 'download' },
      ],
    },
  },
} as const
