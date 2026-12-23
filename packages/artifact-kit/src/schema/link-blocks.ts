import { z } from 'zod'

import { line, tone, label, heading, iconName } from './fields.ts'

/** Связи: кто под кем, кто с кем говорит, как это устроено. */
const node = z.strictObject({
  name: line(60),
  text: line(120).optional(),
  icon: iconName.optional(),
})

export interface Branch {
  name: string
  text?: string | undefined
  via?: string | undefined
  tone?: z.infer<typeof tone> | undefined
  children?: Branch[] | undefined
}

const branch: z.ZodType<Branch> = z.lazy(() =>
  z.strictObject({
    name: line(80),
    text: line(160).optional(),
    via: label(40).optional(),
    tone: tone.optional(),
    children: z.array(branch).max(8).optional(),
  }),
)

export const LINK_BLOCKS = {
  tree: {
    group: 'plans',
    place: 'inside',
    about: 'Who is under whom, or a decision tree: via is the answer on the way to a branch.',
    shape: z.strictObject({ ...heading, root: branch }),
    example: {
      title: 'Where should this go?',
      root: {
        name: 'Is it a secret?',
        children: [
          { name: 'Vault', via: 'yes', tone: 'info', text: 'agents never see the value' },
          { name: 'Page', via: 'no', text: 'opens on your computers' },
        ],
      },
    },
  },
  sequence: {
    group: 'plans',
    place: 'inside',
    about:
      'Who tells whom, from top to bottom. from and to are indexes in actors, back: true is an answer.',
    shape: z.strictObject({
      ...heading,
      actors: z
        .array(z.strictObject({ name: label(30), icon: iconName.optional() }))
        .min(2)
        .max(6),
      messages: z
        .array(
          z.strictObject({
            from: z.number().int().min(0),
            to: z.number().int().min(0),
            text: line(140),
            back: z.boolean().optional(),
          }),
        )
        .min(1)
        .max(40),
    }),
    example: {
      title: 'A second computer signs in',
      actors: [
        { name: 'New laptop', icon: 'laptop' },
        { name: 'Cloud', icon: 'database' },
        { name: 'Old laptop', icon: 'shield-check' },
      ],
      messages: [
        { from: 0, to: 1, text: 'email and code' },
        { from: 1, to: 2, text: 'someone wants to join' },
        { from: 2, to: 1, text: 'the key, sealed', back: true },
      ],
    },
  },
  diagram: {
    group: 'plans',
    place: 'inside',
    about: 'How it works: a common path of boxes, then up to three lanes it splits into.',
    shape: z.strictObject({
      ...heading,
      path: z.array(node).min(2).max(6),
      lanes: z
        .array(
          z.strictObject({
            name: label(40),
            icon: iconName.optional(),
            tone: tone.optional(),
            nodes: z.array(node).min(1).max(4),
          }),
        )
        .max(3)
        .optional(),
    }),
    example: {
      title: 'From a request to a page',
      path: [
        { name: 'Chat', text: 'you ask for an artifact', icon: 'message-circle' },
        { name: 'Check', text: 'outside links do not pass', icon: 'shield-check' },
        { name: 'Page', text: 'appears on the shelf', icon: 'shapes' },
      ],
      lanes: [
        {
          name: 'Private',
          icon: 'lock',
          tone: 'info',
          nodes: [{ name: 'Encrypted', text: 'only you have the key' }],
        },
        {
          name: 'Public',
          icon: 'globe',
          tone: 'good',
          nodes: [{ name: 'Link', text: 'opens for anyone' }],
        },
      ],
    },
  },
} as const
