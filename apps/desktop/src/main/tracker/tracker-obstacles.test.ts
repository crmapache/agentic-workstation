import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerCard, TrackerBoard, TrackerCardFields } from '@shared/tracker'

import { mergeRecords } from '../cloud/sync-records'
import { obstaclesOf } from './tracker-obstacles'
import type { TrackerRecord } from './tracker-records'
import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Доска с одной группой; card - задача в её конце. */
const boardKit = async () => {
  const kit = await trackerKit()

  kits.push(kit)

  const projectId = await kit.make({ kind: 'project.create', title: 'P' })
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: 'F' })
  const groupId = await kit.make({ kind: 'group.create', flowId, title: 'G' })
  const card = (title: string, fields: Partial<TrackerCardFields> = {}) =>
    kit.make({ kind: 'card.create', groupId, fields: { title, ...fields } })
  const update = (id: string, fields: Partial<TrackerCardFields>) =>
    kit.service.apply(PLACE, { kind: 'card.update', id, fields })
  const read = async (id: string) => cardIn(await kit.service.board(PLACE), id)

  return { ...kit, groupId, card, update, read }
}

const cardIn = (board: TrackerBoard, id: string): TrackerCard => {
  const card = board.projects[0]?.flows[0]?.groups[0]?.tasks.find((one) => one.id === id)

  if (!card) throw new Error('карточки нет')

  return card
}

const fresh = (text: string, done = false) => ({ id: '', text, done })

describe('карточка ждёт обстоятельство (ADR 0274)', () => {
  it('недоступна, пока не случились все, и порядок - по появлению', async () => {
    const kit = await boardKit()
    const id = await kit.card('PR', { obstacles: [fresh('ответ Кори'), fresh('  релиз \n BIC ')] })
    let card = await kit.read(id)

    expect(card.blocked).toBe(true)
    expect(card.obstacles.map((one) => one.text)).toEqual(['ответ Кори', 'релиз BIC'])
    expect(await kit.update(id, { done: true })).toEqual({ ok: false, code: 'blocked' })
    expect(await kit.update(id, { doing: true })).toEqual({ ok: false, code: 'blocked' })

    const [first, second] = card.obstacles

    if (!first || !second) throw new Error('обстоятельств нет')

    await kit.update(id, { obstacles: [{ ...first, done: true }, second] })
    card = await kit.read(id)
    expect(card.blocked).toBe(true)
    expect(card.obstacles).toEqual([{ ...first, done: true }, second])

    await kit.update(id, { obstacles: card.obstacles.map((one) => ({ ...one, done: true })) })
    expect((await kit.read(id)).blocked).toBe(false)
    expect((await kit.update(id, { done: true })).ok).toBe(true)
  })

  it('вместе с задачей: держит и то, и другое', async () => {
    const kit = await boardKit()
    const review = await kit.card('Ревью')
    const id = await kit.card('Мерж', { blockedBy: [review], obstacles: [fresh('окно релиза')] })

    await kit.update(review, { done: true })
    expect((await kit.read(id)).blocked).toBe(true)

    await kit.update(id, { obstacles: [] })
    expect(await kit.read(id)).toMatchObject({ blocked: false, obstacles: [] })
  })

  it('«случилось» и «сделано» одной правкой проходят, а сделанной ждущая не рождается', async () => {
    const kit = await boardKit()
    const id = await kit.card('A', { obstacles: [fresh('ответ')] })

    expect((await kit.update(id, { obstacles: [fresh('ответ', true)], done: true })).ok).toBe(true)
    expect(
      await kit.service.apply(PLACE, {
        kind: 'card.create',
        groupId: kit.groupId,
        fields: { title: 'B', done: true, obstacles: [fresh('ответ')] },
      }),
    ).toEqual({ ok: false, code: 'blocked' })
  })

  it('без id обстоятельство узнаётся по тексту, повтор текста - одно', async () => {
    const kit = await boardKit()
    const id = await kit.card('A', { obstacles: [fresh('ответ'), fresh('доступ'), fresh('ответ')] })
    const before = (await kit.read(id)).obstacles

    expect(before).toHaveLength(2)

    await kit.update(id, { obstacles: [fresh('доступ', true), fresh('ответ'), fresh('релиз')] })

    const after = (await kit.read(id)).obstacles

    // Свои id и места остаются, новое - в конец.
    expect(after.map((one) => [one.text, one.done])).toEqual([
      ['ответ', false],
      ['доступ', true],
      ['релиз', false],
    ])
    expect(after.slice(0, 2).map((one) => one.id)).toEqual(before.map((one) => one.id))
  })

  it('пустое, слишком длинное, не список и чужой id - отказ', async () => {
    const kit = await boardKit()
    const id = await kit.card('A')
    const codeOf = async (obstacles: unknown) => {
      const outcome = await kit.update(id, { obstacles: obstacles as never })

      return outcome.ok ? 'ok' : outcome.code
    }

    expect(await codeOf([fresh('  ')])).toBe('badObstacle')
    expect(await codeOf('ответ')).toBe('badObstacle')
    expect(await codeOf([{ id: 'a:b', text: 'x' }])).toBe('badObstacle')
    expect(await codeOf(Array.from({ length: 21 }, (_, index) => fresh(`${index}`)))).toBe(
      'badObstacle',
    )
    expect(await codeOf([fresh('x'.repeat(301))])).toBe('tooLong')
  })

  it('правки двух машин сходятся: здесь отметили, там добавили и сняли', () => {
    const field = (value: unknown, stamp: string): [unknown, string] => [value, stamp]
    const base = { text: 'ответ', done: false, at: 1 }
    const other = { text: 'доступ', done: false, at: 2 }
    const record = (fields: TrackerRecord['fields']): TrackerRecord => ({
      id: 'c',
      kind: 'card',
      fields,
    })
    const here = record({
      'obstacle:a': field({ ...base, done: true }, '3'),
      'obstacle:b': field(other, '1'),
    })
    const there = record({
      'obstacle:a': field(base, '1'),
      'obstacle:b': field(null, '2'),
      'obstacle:c': field({ text: 'релиз', done: false, at: 3 }, '2'),
    })

    for (const merged of [mergeRecords(here, there), mergeRecords(there, here)]) {
      expect(obstaclesOf(merged)).toEqual([
        { id: 'a', text: 'ответ', done: true },
        { id: 'c', text: 'релиз', done: false },
      ])
    }
  })
})
