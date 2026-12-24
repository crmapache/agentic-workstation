import { it, expect } from 'vitest'

import { checkDocument } from '../schema/check.ts'
import { longDocs } from './long-doc.ts'

it.each(Object.entries(longDocs))(
  '%s: подписи до предела проходят проверку - такое пришлёт агент',
  (_, doc) => {
    expect(checkDocument(doc, 'draft')).toEqual(expect.objectContaining({ ok: true }))
  },
)
