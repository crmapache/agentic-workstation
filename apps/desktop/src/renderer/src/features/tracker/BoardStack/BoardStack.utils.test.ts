import { it, expect, describe } from 'vitest'

import type { BoardRef } from './BoardStack.types'
import { isSameBoard, openedBoards } from './BoardStack.utils'

const board = (projectId: string, listId = 'week'): BoardRef => ({ projectId, listId })

describe('какие доски трекера держим', () => {
  it('виденная остаётся, новая встаёт в конец', () => {
    const opened = openedBoards([board('a')], board('b'), ['a', 'b'])

    expect(opened).toEqual([board('a'), board('b')])
    expect(openedBoards(opened, board('a'), ['a', 'b'])).toBe(opened)
  })

  it('у каждого листа проекта доска своя', () => {
    expect(openedBoards([board('a')], board('a', 'kanban'), ['a'])).toEqual([
      board('a'),
      board('a', 'kanban'),
    ])
  })

  it('проект закрыли - его досок нет, открытый заново начинает с начала', () => {
    const opened = [board('a'), board('b')]

    expect(openedBoards(opened, board('b'), ['b'])).toEqual([board('b')])
    // id у открытого заново другой: прежней доски он не получит.
    expect(openedBoards([board('b')], board('a2'), ['b', 'a2'])).toEqual([board('b'), board('a2')])
  })

  it('доску уже закрытого проекта не заводим: иначе стопка менялась бы на каждой отрисовке', () => {
    const opened = [board('a')]

    expect(openedBoards(opened, board('gone'), ['a'])).toBe(opened)
  })

  it('показать нечего (выбор шаблона, трекер спрятан) - виденные ждут', () => {
    const opened = [board('a')]

    expect(openedBoards(opened, null, ['a'])).toBe(opened)
    expect(isSameBoard(board('a'), null)).toBe(false)
  })
})
