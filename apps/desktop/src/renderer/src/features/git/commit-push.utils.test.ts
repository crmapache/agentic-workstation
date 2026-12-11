import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import { commitPushNotice } from './commit-push.utils'

const t = ((key: string, values: Record<string, unknown> = {}) =>
  `${key}${JSON.stringify(values)}`) as unknown as TFunction

describe('итог Commit and push в углу окна', () => {
  it('ушло - угол молчит', () => {
    expect(
      commitPushNotice(
        { outcome: 'pushed', message: 'feat: x\n\nWhy.', by: 'codex', summary: '' },
        t,
      ),
    ).toBeNull()
  })

  it('коммит лёг, push отказал - слова git и тема коммита', () => {
    expect(
      commitPushNotice(
        { outcome: 'committed', message: 'feat: x\n\nWhy.', by: 'claude', details: 'rejected' },
        t,
      ),
    ).toMatchObject({
      tone: 'danger',
      details: 'rejected\n\ngit.commitPush.committedAs{"message":"feat: x"}',
    })
  })

  it('не вышло - шаг в заголовке', () => {
    expect(
      commitPushNotice({ outcome: 'failed', stage: 'message', details: 'codex: limit' }, t),
    ).toEqual({
      tone: 'danger',
      title: 'git.commitPush.failed.message{}',
      details: 'codex: limit',
    })
  })
})
