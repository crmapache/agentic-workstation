import { it, vi, expect, describe } from 'vitest'

import type { TitleSource } from '@shared/conversation'

import type { ConversationRuntime } from '../conversation/conversation-runtime'
import { askTabTitle, titlePrompts } from './model-title'

const LONG =
  'Я хочу, чтобы ты разработал совершенно новые модели персонажей, оружия, выстрелов и турелей с текстурами, плюс красивые анимации для них (все нужные варианты, и те, которых не хватало), и чтобы всё бы'

describe('что модель получает за именем вкладки (ADR 0249)', () => {
  it('первое сообщение - само по себе: догадка-имя и есть его начало', () => {
    expect(
      titlePrompts('Сделай новую модель…', 'Сделай новую модель снайперской винтовки'),
    ).toEqual(['Сделай новую модель снайперской винтовки'])
  })

  it('прежняя догадка - первым сообщением: «Продолжай» один разговор не назовёт', () => {
    expect(titlePrompts(LONG, 'Продолжай, но только винтовку')).toEqual([
      LONG,
      'Продолжай, но только винтовку',
    ])
  })

  it('сообщение с карточкой трекера - агенту словами человека, и догадка совпадает с его началом', () => {
    const text =
      '<tracker-card link="aw://tracker/card/4604ce08">\n#412 Ревью дизайна\nОписание\n</tracker-card>\nСделай по ней'

    expect(titlePrompts('#412 Ревью дизайна Сделай по ней', text)).toEqual([
      '#412 Ревью дизайна Сделай по ней',
    ])
  })

  it('команда «/» и короткое - не называют', () => {
    expect(titlePrompts('', '/compact')).toBeNull()
    expect(titlePrompts(LONG, 'Продолжай')).toBeNull()
  })
})

type Meta = { title: string; titleSource: TitleSource }

/** Разговор, у которого есть только имя: ровно то, что трогает вопрос об имени. */
const runtimeOf = (meta: Meta) =>
  ({
    meta,
    update: (patch: Partial<Meta>) => Object.assign(meta, patch),
  }) as unknown as ConversationRuntime

describe('имя вкладки от модели (ADR 0249)', () => {
  it('имя встаёт вкладке и пишется у провайдера; второй вопрос, пока идёт первый, не задаётся', async () => {
    const meta: Meta = { title: 'Сделай новую модель…', titleSource: 'heuristic' }
    const runtime = runtimeOf(meta)
    let answer: (name: string) => void = () => undefined
    const ask = vi.fn(() => new Promise<string | null>((resolve) => (answer = resolve)))
    const keep = vi.fn(() => Promise.resolve())

    askTabTitle(runtime, { ask, keep }, 'Сделай новую модель снайперской винтовки')
    askTabTitle(runtime, { ask, keep }, 'И ещё турель к ней, пожалуйста')
    answer('Модель снайперской винтовки')
    await vi.waitFor(() => expect(keep).toHaveBeenCalled())

    expect(ask).toHaveBeenCalledTimes(1)
    expect(meta).toEqual({ title: 'Модель снайперской винтовки', titleSource: 'llm' })
    expect(keep).toHaveBeenCalledWith(runtime, 'Модель снайперской винтовки')
  })

  it('имя от человека, данное пока модель думала, остаётся; у названной вкладки не спрашивает', async () => {
    const meta: Meta = { title: 'Сделай новую модель…', titleSource: 'heuristic' }
    let answer: (name: string) => void = () => undefined
    const ask = vi.fn(() => new Promise<string | null>((resolve) => (answer = resolve)))
    const keep = vi.fn(() => Promise.resolve())

    askTabTitle(runtimeOf(meta), { ask, keep }, 'Сделай новую модель снайперской винтовки')
    Object.assign(meta, { title: 'Винтовка', titleSource: 'user' })
    answer('Модель снайперской винтовки')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(meta.title).toBe('Винтовка')
    expect(keep).not.toHaveBeenCalled()

    askTabTitle(runtimeOf(meta), { ask, keep }, 'Ещё одно длинное сообщение')
    expect(ask).toHaveBeenCalledTimes(1)
  })
})
