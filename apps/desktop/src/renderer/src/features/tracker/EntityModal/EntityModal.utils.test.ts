import { it, expect, describe } from 'vitest'

import { entityOp } from './EntityModal.utils'

const GROUP = { kind: 'group' as const, id: 'g', flowId: 'f' }
const opened = { title: 'Пятница', subtitle: '', day: null }

describe('окно группы: день (ADR 0181)', () => {
  it('новая группа уносит день, правка - только тронутое', () => {
    expect(
      entityOp(
        { ...GROUP, id: null },
        { opened, title: 'Пятница', subtitle: '', day: '2026-12-11' },
      ),
    ).toEqual({
      kind: 'group.create',
      flowId: 'f',
      title: 'Пятница',
      subtitle: '',
      day: '2026-12-11',
    })
    expect(entityOp(GROUP, { opened, title: 'Пятница', subtitle: '', day: '2026-12-11' })).toEqual({
      kind: 'group.update',
      id: 'g',
      day: '2026-12-11',
    })
    expect(
      entityOp(GROUP, {
        opened: { ...opened, day: '2026-12-11' },
        title: 'Пятница',
        subtitle: '',
        day: null,
      }),
    ).toEqual({ kind: 'group.update', id: 'g', day: null })
    expect(entityOp(GROUP, { opened, title: 'Пятница', subtitle: '', day: null })).toBeNull()
  })

  it('у потока дня нет', () => {
    expect(
      entityOp(
        { kind: 'flow', id: 'f', projectId: 'p' },
        { opened, title: 'Неделя', subtitle: '', day: '2026-12-11' },
      ),
    ).toEqual({ kind: 'flow.update', id: 'f', title: 'Неделя' })
  })
})
