import { z } from 'zod'

import { line, tone, label, prose } from './fields.ts'

/** Текст страницы: абзацы, списки, цитаты, выноски. */
export const TEXT_BLOCKS = {
  text: {
    group: 'text',
    place: 'any',
    about: 'Paragraphs. An empty line starts a new one. small: true for side notes.',
    shape: z.strictObject({ text: prose, small: z.boolean().optional() }),
    example: {
      text: 'A paragraph with **bold**, a [link](https://example.com), a ==highlight== and `inline code`.\n\nThe second paragraph.',
    },
  },
  lead: {
    group: 'text',
    place: 'inside',
    about: 'The opening paragraph of an article, larger than the rest.',
    shape: z.strictObject({ text: line(1200) }),
    example: {
      text: 'In June I kept a list of every task I had to give twice. By August it had 61 lines.',
    },
  },
  heading: {
    group: 'text',
    place: 'inside',
    about: 'A small heading inside a section.',
    shape: z.strictObject({ text: line(140) }),
    example: { text: 'What changed' },
  },
  list: {
    group: 'text',
    place: 'inside',
    about: 'A plain list; numbered: true when the order matters.',
    shape: z.strictObject({
      items: z.array(line(1200)).min(1).max(60),
      numbered: z.boolean().optional(),
    }),
    example: {
      items: ['**The exact place.** A file, a screen, a link.', 'One good example.'],
      numbered: true,
    },
  },
  checks: {
    group: 'text',
    place: 'inside',
    about: 'A checklist: what is done and what is not.',
    shape: z.strictObject({
      items: z
        .array(z.strictObject({ text: line(), done: z.boolean().optional() }))
        .min(1)
        .max(60),
    }),
    example: { items: [{ text: 'Done and checked', done: true }, { text: 'Not started yet' }] },
  },
  terms: {
    group: 'text',
    place: 'inside',
    about: 'Words and what they mean.',
    shape: z.strictObject({
      items: z
        .array(z.strictObject({ term: line(120), text: line(1200) }))
        .min(1)
        .max(60),
    }),
    example: {
      items: [
        { term: 'Artifact', text: 'A page an agent makes from a chat.' },
        { term: 'Block', text: 'One element of a page: a table, a chart, a quote.' },
      ],
    },
  },
  quote: {
    group: 'text',
    place: 'inside',
    about: 'Someone else’s words, with who said them.',
    shape: z.strictObject({ text: line(1200), who: label().optional(), about: label().optional() }),
    example: {
      text: 'Now I write down what done looks like first.',
      who: 'Anna Reyes',
      about: 'Product lead',
    },
  },
  pull: {
    group: 'text',
    place: 'inside',
    about: 'One thought, large, for people who only skim. At most one or two on a page.',
    shape: z.strictObject({ text: line(240) }),
    example: { text: 'An agent that knows the reason can disagree with you.' },
  },
  callout: {
    group: 'text',
    place: 'inside',
    about: 'A note that must not be missed: info, good, warn or bad.',
    shape: z.strictObject({ tone, title: line(140), text: line(1200) }),
    example: { tone: 'warn', title: 'Careful', text: 'A place where it is easy to slip.' },
  },
  chat: {
    group: 'text',
    place: 'inside',
    about: 'A conversation. mine: true puts the line on the right.',
    shape: z.strictObject({
      lines: z
        .array(z.strictObject({ who: label(), text: line(1200), mine: z.boolean().optional() }))
        .min(1)
        .max(60),
    }),
    example: {
      lines: [
        { who: 'Anna Reyes', text: 'Can we show the page to the client on Friday?' },
        { who: 'Max', text: 'Yes. I want to check the numbers first.', mine: true },
      ],
    },
  },
  formula: {
    group: 'text',
    place: 'inside',
    about: 'A formula in LaTeX, without $ signs.',
    shape: z.strictObject({ tex: source(2000), text: line(300).optional() }),
    example: {
      tex: 'p = \\frac{P \\cdot r}{1 - (1 + r)^{-n}}',
      text: 'Monthly payment for a loan of P at rate r over n months',
    },
  },
  divider: {
    group: 'text',
    place: 'inside',
    about: 'A quiet line between two parts of the same section.',
    shape: z.strictObject({}),
    example: {},
  },
  notes: {
    group: 'text',
    place: 'any',
    about: 'Footnotes. Point at them from any text with [^1], [^2].',
    shape: z.strictObject({ items: z.array(line(1200)).min(1).max(40) }),
    example: { items: ['300 ms is a habit, not a law.'] },
  },
} as const

function source(max: number) {
  return z.string().min(1).max(max)
}
