import { it, expect, describe } from 'vitest'

import { rewind, heardPart, newAnswer } from './mouth-answer'

const playing = (sent: string[], audioMs: number, done = true) => ({
  ...newAnswer('a1', 1),
  voice: 'v',
  sent,
  closed: done,
  started: true,
  done,
  streamStart: 1000,
  audioMs,
  pcm: [],
})

describe('rewind (ADR 0150)', () => {
  it('goes back to the start of the sentence the pause cut', () => {
    const answer = rewind(playing(['Раз два три.', 'Четыре пять.'], 1000), 1000 + 700)

    expect(answer).toMatchObject({ waiting: ['Четыре пять.'], sent: [], started: false })
    expect(answer?.pcm).toBeNull()
  })

  it('says a sentence again whole when the pause cut it at its first word', () => {
    expect(rewind(playing(['Раз два три.', 'Четыре пять.'], 1000), 1000 + 100)?.waiting).toEqual([
      'Раз два три.',
      'Четыре пять.',
    ])
  })

  it('starts from the next sentence when the pause came right between two', () => {
    expect(rewind(playing(['Раз два.', 'Три четыре.'], 1000), 1000 + 500)?.waiting).toEqual([
      'Три четыре.',
    ])
  })

  it('forgets an answer heard to its end', () => {
    expect(rewind(playing(['Готово.'], 500), 1000 + 460)).toBeNull()
  })

  it('says an answer whose sound had not all come yet from its start, with what waits after it', () => {
    const answer = { ...playing(['Раз два.', 'Три.'], 400, false), waiting: ['Четыре.'] }

    expect(rewind(answer, 1000 + 390)?.waiting).toEqual(['Раз два.', 'Три.', 'Четыре.'])
  })

  it('keeps an answer that has not started yet as it is', () => {
    const answer = { ...newAnswer('a2', 1), sent: ['Потом.'], closed: true }

    expect(rewind(answer, 5000)).toMatchObject({ waiting: ['Потом.'], closed: true })
  })
})

describe('heardPart', () => {
  it('counts heard words by the share of sound played', () => {
    expect(heardPart('Раз два три четыре', 0.5)).toBe('Раз два')
  })
})
