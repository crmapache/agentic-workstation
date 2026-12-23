import { z } from 'zod'

import { line, label, source } from './fields.ts'

/** Код, изменения, команды, папки, запросы и таблицы базы. */
export interface Leaf {
  name: string
  note?: string | undefined
  files?: Leaf[] | undefined
}

const leaf: z.ZodType<Leaf> = z.lazy(() =>
  z.strictObject({
    name: label(120),
    note: label(60).optional(),
    files: z.array(leaf).max(100).optional().describe('what is inside, for a folder'),
  }),
)

export const CODE_BLOCKS = {
  code: {
    group: 'code',
    place: 'inside',
    about: 'A snippet with a copy button.',
    shape: z.strictObject({
      code: source,
      name: label(120).optional().describe('file name or what it is'),
      lang: label(20).optional(),
    }),
    example: {
      name: 'src/list.ts',
      lang: 'ts',
      code: 'const rows = await getAll(ids)\nreturn render(rows)',
    },
  },
  diff: {
    group: 'code',
    place: 'inside',
    about: 'A change: lines start with "+", "-" or a space.',
    shape: z.strictObject({ name: label(200), text: source }),
    example: {
      name: 'src/list/rows.ts',
      text: ' const rows = await load(ids)\n-for (const id of ids) rows.push(await get(id))\n+const rows = await getAll(ids)\n return render(rows)',
    },
  },
  terminal: {
    group: 'code',
    place: 'inside',
    about: 'Commands and what they printed.',
    shape: z.strictObject({
      name: label(60).optional(),
      lines: z
        .array(
          z.strictObject({
            kind: z.enum(['command', 'output', 'ok', 'error']),
            text: z.string().max(2000),
          }),
        )
        .min(1)
        .max(200),
    }),
    example: {
      name: 'Terminal',
      lines: [
        { kind: 'command', text: 'pnpm test list' },
        { kind: 'output', text: '12 files, 148 tests' },
        { kind: 'ok', text: 'All passed in 3.1 s' },
      ],
    },
  },
  folders: {
    group: 'code',
    place: 'inside',
    about: 'A tree of folders and files.',
    shape: z.strictObject({ files: z.array(leaf).min(1).max(100) }),
    example: {
      files: [
        { name: 'src', files: [{ name: 'rows.ts', note: 'changed' }, { name: 'index.ts' }] },
        { name: 'README.md' },
      ],
    },
  },
  endpoint: {
    group: 'code',
    place: 'inside',
    about: 'A server request: method, address, parameters, a sample answer.',
    shape: z.strictObject({
      method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
      path: label(300),
      text: line(600).optional(),
      params: z
        .array(
          z.strictObject({
            name: label(80),
            type: label(40),
            text: line(300).optional(),
            required: z.boolean().optional(),
          }),
        )
        .max(40)
        .optional(),
      reply: source.optional(),
    }),
    example: {
      method: 'POST',
      path: '/v1/pages/{id}/comments',
      text: 'Leaves a comment on a public page.',
      params: [
        { name: 'name', type: 'string', text: 'How the guest signs the comment.', required: true },
        { name: 'place', type: 'object', text: 'The words it is about.' },
      ],
      reply: '{ "id": "cm_81f" }',
    },
  },
  schema: {
    group: 'code',
    place: 'inside',
    about: 'Database tables: fields, types, key: true for the key, ref for what a field points at.',
    shape: z.strictObject({
      tables: z
        .array(
          z.strictObject({
            name: label(80),
            text: line(200).optional(),
            fields: z
              .array(
                z.strictObject({
                  name: label(80),
                  type: label(40),
                  key: z.boolean().optional(),
                  ref: label(120).optional(),
                }),
              )
              .min(1)
              .max(60),
          }),
        )
        .min(1)
        .max(20),
    }),
    example: {
      tables: [
        {
          name: 'pages',
          text: 'one row per artifact',
          fields: [
            { name: 'id', type: 'uuid', key: true },
            { name: 'owner', type: 'uuid', ref: 'accounts.id' },
          ],
        },
        {
          name: 'accounts',
          fields: [
            { name: 'id', type: 'uuid', key: true },
            { name: 'email', type: 'text' },
          ],
        },
      ],
    },
  },
} as const
