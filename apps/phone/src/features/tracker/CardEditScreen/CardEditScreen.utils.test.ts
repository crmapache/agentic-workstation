import { it, expect, describe } from 'vitest'

import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import { formOf, canSave, ALL_EXACT, changedFields } from './CardEditScreen.utils'

const card = (over: Partial<TrackerCardWire> = {}): TrackerCardWire => ({
  id: 'c-1',
  number: 7,
  title: 'Call Anna',
  subtitle: '',
  due: { date: '2026-12-21', time: '10:00' },
  repeat: false,
  priority: 2,
  doing: false,
  done: false,
  blocked: false,
  waits: [],
  run: null,
  place: { project: 'Main', flow: 'Week', group: 'Monday' },
  description: 'See ~/notes.md',
  rule: null,
  doneAt: null,
  blockers: [],
  unblocks: [],
  scenario: null,
  clock: '24h',
  groupId: 'g-1',
  lock: null,
  exact: { title: true, subtitle: true, description: false },
  ...over,
})

describe('форма карточки (ADR 0259)', () => {
  it('новая - всё заполненное, правка - только тронутое', () => {
    const fresh = { ...formOf(null), title: ' Call Bob ', date: '2026-12-22', priority: 1 as const }

    expect(changedFields(fresh, null, ALL_EXACT)).toEqual({
      title: 'Call Bob',
      due: { date: '2026-12-22', time: null },
      priority: 1,
    })

    const one = card()

    expect(changedFields(formOf(one), one, one.exact ?? ALL_EXACT)).toEqual({})
    expect(
      changedFields({ ...formOf(one), time: '', doing: true }, one, one.exact ?? ALL_EXACT),
    ).toEqual({ due: { date: '2026-12-21', time: null }, doing: true })
  })

  it('урезанный или с метками папок текст не уходит, у закрытой - только тексты и отметки', () => {
    const one = card()
    const exact = one.exact ?? ALL_EXACT

    expect(changedFields({ ...formOf(one), description: 'Other' }, one, exact)).toEqual({})

    const locked = card({ lock: 'run' })

    expect(
      changedFields({ ...formOf(locked), title: 'New', date: '', priority: 4 }, locked, exact),
    ).toEqual({ title: 'New' })
  })

  it('сохранить - с заголовком и, у правки, с переменой', () => {
    expect(canSave(formOf(null), {}, true)).toBe(false)
    expect(canSave({ ...formOf(null), title: 'x' }, { title: 'x' }, true)).toBe(true)
    expect(canSave(formOf(card()), {}, false)).toBe(false)
  })
})
