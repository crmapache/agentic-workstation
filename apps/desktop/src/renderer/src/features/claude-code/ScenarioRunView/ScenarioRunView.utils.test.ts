import { it, expect, describe } from 'vitest'

import { openingOf, roadMoodOf, presentScroll } from './ScenarioRunView.utils'

describe('presentScroll', () => {
  it('ничего не началось - план с первой карточки', () => {
    expect(presentScroll(null, 2_000, 500)).toBe(0)
  })

  it('остаток впереди влезает в экран - до самого низа', () => {
    // Впереди 250 из 500: меньше 60% экрана.
    expect(presentScroll(1_750, 2_000, 500)).toBe(1_500)
  })

  it('впереди длинный пунктир - настоящее на трёх четвертях высоты', () => {
    expect(presentScroll(1_000, 3_000, 400)).toBe(700)
  })

  it('не выше начала и не ниже конца', () => {
    expect(presentScroll(100, 3_000, 400)).toBe(0)
    expect(presentScroll(300, 300, 400)).toBe(0)
  })
})

describe('openingOf', () => {
  const going = { state: 'running' as const, error: '', question: null, limit: null }

  it('идущий прогон - у настоящего', () => {
    expect(openingOf(going)).toBe('present')
  })

  it('наверх - когда наверху то, что читать первым', () => {
    const question = {
      stepKey: 's:c:1',
      title: 'Into the report?',
      tool: 'AskUserQuestion',
      detail: '',
      options: ['Yes', 'No'],
      askedAt: 1,
    }

    expect(openingOf({ ...going, state: 'done' })).toBe('top')
    expect(openingOf({ ...going, error: 'boom' })).toBe('top')
    expect(openingOf({ ...going, state: 'blocked', question })).toBe('top')
    expect(
      openingOf({
        ...going,
        state: 'paused',
        limit: { account: '', window: 'five_hour', until: 1, reason: 'limit' },
      }),
    ).toBe('top')
  })
})

describe('roadMoodOf', () => {
  it('вопрос - ждёт человека, конец - настоящего нет', () => {
    expect(roadMoodOf('running')).toBe('working')
    expect(roadMoodOf('starting')).toBe('working')
    expect(roadMoodOf('blocked')).toBe('asking')
    expect(roadMoodOf('paused')).toBe('paused')
    expect(roadMoodOf('stopped')).toBe('over')
    expect(roadMoodOf('done')).toBe('over')
  })
})
