import { it, expect, describe } from 'vitest'

import {
  FEEDBACK_MAX_FILES,
  FEEDBACK_MAX_FILE_BYTES,
  FEEDBACK_MAX_TOTAL_BYTES,
} from '@shared/claude-feedback'

import type { PickedFile } from './feedback-budget'
import { admitPicked, fitForSending } from './feedback-budget'

const MB = 1024 * 1024

const ids = () => {
  let next = 1

  return () => `a${next++}`
}

const file = (name: string, bytes: number): PickedFile => ({
  id: name,
  name,
  bytes,
  path: `/f/${name}`,
})

describe('бюджет вложений', () => {
  it('отказ по файлу, а не за весь выбор', () => {
    const { picked, note } = admitPicked(
      [],
      [
        { path: '/f/a', name: 'a', bytes: MB },
        { path: '/f/big', name: 'big', bytes: FEEDBACK_MAX_FILE_BYTES + 1 },
        { path: '/f/dir', name: 'dir', bytes: null },
        { path: '/f/b', name: 'b', bytes: 2 * MB },
      ],
      ids(),
    )

    expect(picked.map((item) => item.name)).toEqual(['a', 'b'])
    expect(picked.map((item) => item.id)).toEqual(['a1', 'a2'])
    expect(note).toEqual({ tooBig: 1, noRoom: 0, unreadable: 1, already: 0 })
  })

  it('уже в списке, не больше десяти и не больше общего бюджета', () => {
    const ten = Array.from({ length: FEEDBACK_MAX_FILES }, (_, index) => file(`f${index}`, 1))

    expect(admitPicked(ten, [{ path: '/f/new', name: 'new', bytes: 1 }], ids()).note).toEqual({
      tooBig: 0,
      noRoom: 1,
      unreadable: 0,
      already: 0,
    })

    const heavy = [file('h1', 9 * MB), file('h2', 9 * MB)]
    const { picked, note } = admitPicked(
      heavy,
      [
        { path: '/f/h1', name: 'h1', bytes: 9 * MB },
        { path: '/f/h3', name: 'h3', bytes: 3 * MB },
        { path: '/f/h4', name: 'h4', bytes: 2 * MB },
      ],
      ids(),
    )

    expect(picked.map((item) => item.name)).toEqual(['h1', 'h2', 'h4'])
    expect(note).toEqual({ tooBig: 0, noRoom: 1, unreadable: 0, already: 1 })
  })

  it('всё встало - сказать нечего', () => {
    expect(admitPicked([], [{ path: '/f/a', name: 'a', bytes: 5 }], ids()).note).toBeNull()
  })

  it('перед отправкой: пропавший, переросший и не влезший названы, размер свежий', () => {
    const { going, left } = fitForSending([
      { file: file('log', 1), bytes: 3 * MB },
      { file: file('gone', 1), bytes: null },
      { file: file('grew', 1), bytes: FEEDBACK_MAX_FILE_BYTES + 1 },
      { file: file('nine', 1), bytes: 9 * MB },
      { file: file('fat', 1), bytes: FEEDBACK_MAX_TOTAL_BYTES - 12 * MB + 1 },
      { file: file('small', 1), bytes: 10 },
    ])

    expect(going.map((item) => [item.name, item.bytes])).toEqual([
      ['log', 3 * MB],
      ['nine', 9 * MB],
      ['small', 10],
    ])
    expect(left).toEqual([
      { name: 'gone', reason: 'gone' },
      { name: 'grew', reason: 'grew' },
      { name: 'fat', reason: 'noRoom' },
    ])
  })
})
