import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerFlow, TrackerGroup } from '@shared/tracker'

import { rowStartOf, spanInView, columnAlignedLeft } from './FlowSection.utils'

const card = (id: string, done: boolean): TrackerCard => ({
  id,
  title: id,
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done,
  doneAt: null,
  scenario: null,
  autoRun: false,
  autoRunFailure: null,
  autoRunSent: false,
  run: null,
  lock: null,
})

const group = (id: string, tasks: TrackerGroup['tasks']): TrackerGroup => ({
  id,
  title: id,
  subtitle: '',
  tasks,
})

const flow = (groups: TrackerGroup[]): TrackerFlow => ({
  id: 'f',
  title: 'F',
  subtitle: '',
  groups,
})

describe('куда встаёт ряд при открытии', () => {
  it('к первой колонке, где есть невыполненное, - и в продолжениях тоже', () => {
    expect(
      rowStartOf(
        flow([
          group('done', [{ ...card('a', true), followUps: [] }]),
          group('chain', [{ ...card('b', true), followUps: [card('b1', false)] }]),
          group('later', [{ ...card('c', false), followUps: [] }]),
        ]),
      ),
    ).toEqual({ kind: 'group', id: 'chain' })
  })

  it('пустая колонка не работа: её пропускают', () => {
    expect(
      rowStartOf(
        flow([group('empty', []), group('open', [{ ...card('a', false), followUps: [] }])]),
      ),
    ).toEqual({ kind: 'group', id: 'open' })
  })

  it('сделано всё - в конец ряда; колонок нет - в начало', () => {
    expect(rowStartOf(flow([group('done', [{ ...card('a', true), followUps: [] }])]))).toEqual({
      kind: 'end',
    })
    expect(rowStartOf(flow([]))).toBeNull()
  })

  it('карточек нет вовсе (неделя с пустыми днями) - в начало, а не к пустым выходным', () => {
    expect(rowStartOf(flow([group('mon', []), group('sat', []), group('sun', [])]))).toBeNull()
  })
})

describe('место ряда - начало колонки', () => {
  const starts = [0, 280, 560, 840, 1120]

  it('колонка дальше конца прокрутки - встаёт ближайшая слева, целиком', () => {
    expect(columnAlignedLeft(starts, 840, 2000)).toBe(840)
    expect(columnAlignedLeft(starts, 1120, 1000)).toBe(840)
  })

  it('конец ряда - не обрезанная слева колонка, а начало последней, что влезает', () => {
    expect(columnAlignedLeft(starts, 1050, 1050)).toBe(840)
  })

  it('колонок нет или ряд не листается - начало', () => {
    expect(columnAlignedLeft([], 500, 900)).toBe(0)
    expect(columnAlignedLeft(starts, 840, 0)).toBe(0)
  })

  it('видна ли колонка целиком - с запасом на дробные пиксели', () => {
    expect(spanInView({ start: 280, end: 540 }, 280, 400)).toBe(true)
    expect(spanInView({ start: 279.6, end: 540 }, 280, 400)).toBe(true)
    expect(spanInView({ start: 560, end: 820 }, 280, 400)).toBe(false)
    expect(spanInView({ start: 0, end: 260 }, 280, 400)).toBe(false)
  })
})
