import { it, expect, describe, afterEach } from 'vitest'

import { TRACKER_HITS_LIMIT } from '@shared/tracker-search'

import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/**
 * Доска: вкладка Main, поток «Неделя 51», группы «Понедельник» и «Вторник». Часы идут на секунду с
 * каждой правкой: порядок комментариев - по времени, и в одну миллисекунду его решал бы id.
 */
const boardKit = async () => {
  let clock = Date.UTC(2026, 11, 21)
  const kit = await trackerKit({ now: () => (clock += 1000) })

  kits.push(kit)

  const projectId = await kit.make({ kind: 'project.create', title: 'Main' })
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: 'Неделя 51' })
  const monday = await kit.make({ kind: 'group.create', flowId, title: 'Понедельник' })
  const tuesday = await kit.make({ kind: 'group.create', flowId, title: 'Вторник' })
  const card = (title: string, fields: Record<string, unknown> = {}, groupId = monday) =>
    kit.make({ kind: 'card.create', groupId, fields: { title, ...fields } })
  const find = async (query: string) => {
    const { hits, total } = await kit.service.search(PLACE, query)
    const board = await kit.service.board(PLACE)
    const cards = board.projects.flatMap((one) =>
      one.flows.flatMap((flow) => flow.groups.flatMap((group) => group.tasks)),
    )

    return {
      total,
      snippets: hits.map((hit) => hit.snippet),
      titles: hits.map((hit) => cards.find((one) => one.id === hit.cardId)?.title),
    }
  }

  return { ...kit, projectId, tuesday, card, find }
}

describe('поиск по доске (ADR 0264)', () => {
  it('находит по обстоятельству, которого карточка ждёт (ADR 0274), - ниже заголовка, с куском', async () => {
    const { card, find } = await boardKit()

    await card('Мерж', { obstacles: [{ id: '', text: 'Ответ Кори про окно', done: false }] })
    await card('Написать Кори')

    expect(await find('кори')).toMatchObject({
      titles: ['Написать Кори', 'Мерж'],
      snippets: [null, { place: 'obstacle', text: 'Ответ Кори про окно' }],
    })
  })

  it('номер: точный выше начала номера и цифр в тексте, решётка - только номер', async () => {
    const { card, find } = await boardKit()

    for (let index = 1; index <= 12; index += 1) await card(`Карточка ${index}`)
    await card('Лимит 1 строка')

    expect((await find('1')).titles.slice(0, 1)).toEqual(['Карточка 1'])
    expect((await find('#1')).titles).toEqual([
      'Карточка 1',
      'Лимит 1 строка',
      'Карточка 12',
      'Карточка 11',
      'Карточка 10',
    ])
    expect((await find('#12')).titles).toEqual(['Карточка 12'])
    expect((await find('#99')).total).toBe(0)
  })

  it('чем заметнее место, тем выше: заголовок, подзаголовок, описание, комментарий, группа', async () => {
    const { apply, card, tuesday, find } = await boardKit()
    const logged = await card('Первая')

    await apply({ kind: 'comment.create', cardId: logged, text: 'Обсудили вторник' })
    await card('Вторая', { description: 'перенести на вторник' })
    await card('Третья', { subtitle: 'вторник' })
    await card('Повторник недели')
    await card('Вторник: созвон')
    await card('Пятая', {}, tuesday)

    expect((await find('вторник')).titles).toEqual([
      'Вторник: созвон',
      'Повторник недели',
      'Третья',
      'Вторая',
      'Первая',
      'Пятая',
    ])
  })

  it('все слова запроса, хоть и в разных местах; подряд в заголовке - выше', async () => {
    const { card, find } = await boardKit()

    await card('Лимиты', { description: 'у банка сменились' })
    await card('Банк: новые лимиты')
    await card('Новые лимиты банка')
    await card('Только лимиты')

    expect((await find('лимиты банк')).titles).toEqual([
      'Новые лимиты банка',
      'Банк: новые лимиты',
      'Лимиты',
    ])
  })

  it('из равных несделанные выше, новые выше старых', async () => {
    const { card, find } = await boardKit()

    await card('Отчёт старый')
    await card('Отчёт новый')
    await card('Отчёт сделан', { done: true })

    expect((await find('отчет')).titles).toEqual(['Отчёт новый', 'Отчёт старый', 'Отчёт сделан'])
  })

  it('кусок - откуда нашлось: описание вокруг слова, свежий комментарий, решение пункта', async () => {
    const { apply, make, card, find } = await boardKit()

    await card('Описание', {
      description: `${'начало '.repeat(20)}\n\nключ ${'конец '.repeat(60)}`,
    })

    const [snippet] = (await find('ключ')).snippets

    expect(snippet?.place).toBe('description')
    expect(snippet?.text).toMatch(/^…начало .*ключ конец .*конец…$/)
    expect(snippet?.text).not.toContain('\n')

    const logged = await card('Лог')

    await apply({ kind: 'comment.create', cardId: logged, text: 'пароль старый' })
    await apply({ kind: 'comment.create', cardId: logged, text: 'пароль новый' })
    expect((await find('пароль')).snippets).toEqual([{ place: 'comment', text: 'пароль новый' }])

    const open = await make({ kind: 'comment.create', cardId: logged, text: 'ждём', open: true })

    await apply({ kind: 'comment.resolve', id: open, text: 'ответили письмом' })
    expect((await find('письмом')).snippets).toEqual([
      { place: 'comment', text: 'ждём ответили письмом' },
    ])
  })

  it('всё видно в подписи или в пути - куска нет', async () => {
    const { card, find } = await boardKit()

    await card('Созвон', { description: 'созвон в пятницу' })

    expect((await find('созвон')).snippets).toEqual([null])
    expect((await find('созвон понедельник')).snippets).toEqual([null])
  })

  it('удалённые, архивные и чужие карточки не находятся', async () => {
    const { apply, make, card, find, service, projectId } = await boardKit()

    await apply({ kind: 'card.delete', id: await card('Созвон удалён') })

    const other = { rootPath: '/work/other', name: 'other', home: false }
    const elsewhere = await make({ kind: 'project.create', title: 'Созвон' }, other)

    expect(elsewhere).not.toBe('')
    expect((await find('созвон')).total).toBe(0)

    await card('Созвон')
    expect((await find('созвон')).total).toBe(1)

    await apply({ kind: 'project.archive', id: projectId })
    expect((await service.search(PLACE, 'созвон')).total).toBe(0)
  })

  it('пустой запрос и проект без доски - пусто, доска не заводится', async () => {
    const { card, find, service, book } = await boardKit()

    await card('Созвон')
    expect((await find('  ')).total).toBe(0)
    expect((await find('#')).total).toBe(0)

    const stranger = { rootPath: '/work/none', name: 'none', home: false }

    expect(await service.search(stranger, 'созвон')).toEqual({ hits: [], total: 0 })
    expect(book.binding(stranger.rootPath)).toBeNull()
  })

  it('больше потолка - первые из них и сколько всего', async () => {
    const { card, service } = await boardKit()

    for (let index = 0; index < TRACKER_HITS_LIMIT + 3; index += 1) await card(`Строка ${index}`)

    const { hits, total } = await service.search(PLACE, 'строка')

    expect(hits).toHaveLength(TRACKER_HITS_LIMIT)
    expect(total).toBe(TRACKER_HITS_LIMIT + 3)
  })
})
