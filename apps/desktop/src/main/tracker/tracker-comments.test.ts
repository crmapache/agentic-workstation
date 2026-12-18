import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach } from 'vitest'

import type { TrackerDue, TrackerBoard } from '@shared/tracker'
import { expandCardText } from '@shared/tracker-text'

import { TrackerFileStore } from './tracker-files'
import { PLACE, trackerKit } from './tracker-test-kit'

const kits: { service: { close: () => Promise<void> } }[] = []

afterEach(async () => {
  await Promise.all(kits.splice(0).map((kit) => kit.service.close()))
})

/** Доска с одной карточкой и папкой файлов во временной папке. */
const commentKit = async (now?: () => number) => {
  const dir = await mkdtemp(join(tmpdir(), 'aw-comments-'))
  const store = new TrackerFileStore(join(dir, 'files'))
  const kit = await trackerKit({ files: store, ...(now ? { now } : {}) })

  kits.push(kit)

  const projectId = await kit.make({ kind: 'project.create', title: 'P' })
  const flowId = await kit.make({ kind: 'flow.create', projectId, title: 'F' })
  const groupId = await kit.make({ kind: 'group.create', flowId, title: 'G' })
  const cardId = await kit.make({ kind: 'card.create', groupId, fields: { title: 'Задача' } })
  const shot = async (name = 'shot.png', body = 'png bytes') => {
    const path = join(dir, name)

    await writeFile(path, body)

    return store.stageFrom(path)
  }

  return { ...kit, dir, store, projectId, cardId, shot }
}

const countOf = (board: TrackerBoard, cardId: string) =>
  board.projects[0]?.flows[0]?.groups[0]?.tasks.find((one) => one.id === cardId)?.comments

describe('комментарии карточки (ADR 0236)', () => {
  it('лог по времени: текст, автор, файлы; описание карточки не трогается', async () => {
    let clock = 1000
    const kit = await commentKit(() => clock)
    const file = await kit.shot()

    await kit.make({ kind: 'comment.create', cardId: kit.cardId, text: 'Нашёл причину' })
    clock = 2000
    await kit.service.apply(
      PLACE,
      { kind: 'comment.create', cardId: kit.cardId, text: '', fileIds: [file.id] },
      { kind: 'ai', provider: 'claude' },
    )

    const comments = await kit.service.comments(PLACE, kit.cardId)

    expect(comments).toMatchObject([
      { text: 'Нашёл причину', author: { kind: 'person' }, createdAt: 1000, files: [] },
      {
        text: '',
        author: { kind: 'ai', provider: 'claude' },
        createdAt: 2000,
        files: [{ id: file.id, name: 'shot.png', type: 'image/png', state: 'local' }],
      },
    ])
    expect(comments?.[1]?.files[0]).toMatchObject({ uploading: true, size: 9 })
    expect(await readFile(kit.store.pathOf(file.id, 'shot.png'), 'utf8')).toBe('png bytes')
    expect(countOf(await kit.service.board(PLACE), kit.cardId)).toBe(2)
  })

  it('пустой комментарий, чужой и уже приложенный файл - отказ, файл можно приложить снова', async () => {
    const kit = await commentKit()
    const file = await kit.shot()
    const create = (fileIds: string[], text = '') =>
      kit.service.apply(PLACE, { kind: 'comment.create', cardId: kit.cardId, text, fileIds })

    expect(await create([])).toEqual({ ok: false, code: 'emptyComment' })
    expect(await create([file.id, 'not-staged'])).toEqual({ ok: false, code: 'badFile' })
    expect((await create([file.id])).ok).toBe(true)
    expect(await create([file.id], 'again')).toEqual({ ok: false, code: 'badFile' })
  })

  it('правка текста ставит время правки, убранный файл уходит, пустым комментарий не остаётся', async () => {
    let clock = 1000
    const kit = await commentKit(() => clock)
    const file = await kit.shot()
    const id = await kit.make({
      kind: 'comment.create',
      cardId: kit.cardId,
      text: 'было',
      fileIds: [file.id],
    })

    clock = 5000
    await kit.apply({ kind: 'comment.update', id, text: 'стало' })

    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]).toMatchObject({
      text: 'стало',
      editedAt: 5000,
      files: [{ id: file.id }],
    })
    expect(
      await kit.service.apply(PLACE, {
        kind: 'comment.update',
        id,
        text: '',
        removeFileIds: [file.id],
      }),
    ).toEqual({ ok: false, code: 'emptyComment' })

    const { removed } = await kit.apply({ kind: 'comment.update', id, removeFileIds: [file.id] })

    expect(removed).toEqual([file.id])
    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]?.files).toEqual([])
  })

  it('удаление карточки уносит лог с файлами, «Undo» возвращает всё', async () => {
    const kit = await commentKit()
    const file = await kit.shot()
    const id = await kit.make({
      kind: 'comment.create',
      cardId: kit.cardId,
      text: 'лог',
      fileIds: [file.id],
    })
    const { removed } = await kit.apply({ kind: 'card.delete', id: kit.cardId })

    expect(removed).toEqual(expect.arrayContaining([kit.cardId, id, file.id]))
    expect(await kit.service.comments(PLACE, kit.cardId)).toBeNull()

    await kit.apply({ kind: 'undelete', ids: removed })

    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]).toMatchObject({
      text: 'лог',
      files: [{ id: file.id }],
    })
  })

  it('комментарий удаляется со своими файлами; закрытую карточку комментировать можно', async () => {
    const kit = await commentKit()
    const id = await kit.make({ kind: 'comment.create', cardId: kit.cardId, text: 'x' })
    const { removed } = await kit.apply({ kind: 'comment.delete', id })

    expect(removed).toEqual([id])
    expect(await kit.service.comments(PLACE, kit.cardId)).toEqual([])

    await kit.apply({ kind: 'card.update', id: kit.cardId, fields: { done: true } })

    expect(
      (await kit.service.apply(PLACE, { kind: 'comment.create', cardId: kit.cardId, text: 'y' }))
        .ok,
    ).toBe(true)
  })

  it('архивный проект не комментируют, чужая доска комментариев не видит', async () => {
    const kit = await commentKit()

    expect(await kit.service.comments({ ...PLACE, rootPath: '/other' }, kit.cardId)).toBeNull()

    await kit.apply({ kind: 'project.archive', id: kit.projectId })

    expect(
      await kit.service.apply(PLACE, { kind: 'comment.create', cardId: kit.cardId, text: 'z' }),
    ).toEqual({ ok: false, code: 'archived' })
  })

  it('лог текстом для сценария: время, автор, текст, файл с путём; {{card}} и {{comments}}', async () => {
    const kit = await commentKit(() => new Date(2026, 11, 18, 14, 5).getTime())
    const file = await kit.shot('log.txt', 'trace')

    await kit.make({
      kind: 'comment.create',
      cardId: kit.cardId,
      text: 'Сделал',
      fileIds: [file.id],
    })

    const log = kit.service.logOf(kit.cardId)

    expect(log).toBe(
      `2026-12-18 14:05, person:\nСделал\nFiles: log.txt (${kit.store.pathOf(file.id, 'log.txt')})`,
    )
    expect(
      expandCardText('{{card}}|{{comments}}', {
        title: 'T',
        subtitle: '',
        description: 'D',
        log,
      }),
    ).toBe(`T\n\nD\n\nComments (the log of the work on this card, oldest first):\n${log}|${log}`)
    expect(expandCardText('{{card}}', { title: 'T', subtitle: '', description: 'D' })).toBe(
      'T\n\nD',
    )
  })
})

describe('открытые комментарии - пункты со сроком (ADR 0237)', () => {
  const cardIn = (board: TrackerBoard, id: string) =>
    board.projects[0]?.flows[0]?.groups[0]?.tasks.find((one) => one.id === id)

  it('пункт со сроком считается на карточке, ближайший срок - среди открытых, срок карточки не трогается', async () => {
    let clock = 1000
    const kit = await commentKit(() => clock)
    const create = (text: string, open: boolean, due: TrackerDue | null = null) => {
      clock += 1

      return kit.make({ kind: 'comment.create', cardId: kit.cardId, text, open, due })
    }

    await kit.apply({
      kind: 'card.update',
      id: kit.cardId,
      fields: { due: { date: '2026-12-31', time: null } },
    })
    await create('Ждём Машу: окружение с новым BIC', true, { date: '2026-12-18', time: '12:00' })
    const denis = await create('Ждём Дениса: счета в ЦС', true, {
      date: '2026-12-21',
      time: '08:00',
    })
    await create('Обещали банку сообщить о релизе', true)
    await create('Просто запись лога', false)

    let card = cardIn(await kit.service.board(PLACE), kit.cardId)

    expect(card?.due).toEqual({ date: '2026-12-31', time: null })
    expect(card?.checks).toEqual({ open: 3, next: { date: '2026-12-18', time: '12:00' } })

    const comments = await kit.service.comments(PLACE, kit.cardId)

    expect(comments?.map((one) => [one.status, one.due?.date ?? null])).toEqual([
      ['open', '2026-12-18'],
      ['open', '2026-12-21'],
      ['open', null],
      [null, null],
    ])

    await kit.apply({ kind: 'comment.update', id: denis, due: { date: '2026-12-17', time: null } })
    card = cardIn(await kit.service.board(PLACE), kit.cardId)
    expect(card?.checks.next).toEqual({ date: '2026-12-17', time: null })
  })

  it('решить с пояснением и открыть снова; решённый остаётся в логе на месте', async () => {
    let clock = 1000
    const kit = await commentKit(() => clock)
    const id = await kit.make({
      kind: 'comment.create',
      cardId: kit.cardId,
      text: 'Ждём Машу',
      open: true,
      due: { date: '2026-12-18', time: '12:00' },
    })

    clock = 5000
    await kit.service.apply(
      PLACE,
      { kind: 'comment.resolve', id, text: '> Готово, BIC обновлён\n[сообщение](https://chat/1)' },
      { kind: 'ai', provider: 'claude', via: { kind: 'task', id: 't1', title: 'Сводка дня' } },
    )

    let [comment] = (await kit.service.comments(PLACE, kit.cardId)) ?? []

    expect(comment).toMatchObject({
      status: 'resolved',
      due: { date: '2026-12-18', time: '12:00' },
      resolution: {
        at: 5000,
        text: '> Готово, BIC обновлён\n[сообщение](https://chat/1)',
        by: {
          kind: 'ai',
          provider: 'claude',
          via: { kind: 'task', id: 't1', title: 'Сводка дня' },
        },
      },
    })
    expect(cardIn(await kit.service.board(PLACE), kit.cardId)?.checks).toEqual({
      open: 0,
      next: null,
    })
    expect(await kit.service.apply(PLACE, { kind: 'comment.resolve', id, text: '' })).toEqual({
      ok: false,
      code: 'notOpen',
    })

    await kit.apply({ kind: 'comment.reopen', id })
    ;[comment] = (await kit.service.comments(PLACE, kit.cardId)) ?? []

    expect(comment).toMatchObject({ status: 'open', resolution: null })
    expect(await kit.service.apply(PLACE, { kind: 'comment.reopen', id })).toEqual({
      ok: false,
      code: 'notOpen',
    })
  })

  it('запись лога становится пунктом и обратно; срок - только у пункта, решённый - сначала открыть', async () => {
    const kit = await commentKit()
    const id = await kit.make({ kind: 'comment.create', cardId: kit.cardId, text: 'x' })
    const due = { date: '2026-12-20', time: null }

    expect(await kit.service.apply(PLACE, { kind: 'comment.update', id, due })).toEqual({
      ok: false,
      code: 'notOpen',
    })

    await kit.apply({ kind: 'comment.update', id, open: true, due })
    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]).toMatchObject({
      status: 'open',
      due,
    })

    await kit.apply({ kind: 'comment.update', id, open: false })
    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]).toMatchObject({
      status: null,
      due: null,
    })

    await kit.apply({ kind: 'comment.update', id, open: true })
    await kit.apply({ kind: 'comment.resolve', id, text: 'done' })
    expect(await kit.service.apply(PLACE, { kind: 'comment.update', id, open: false })).toEqual({
      ok: false,
      code: 'notOpen',
    })
    expect(
      await kit.service.apply(PLACE, {
        kind: 'comment.create',
        cardId: kit.cardId,
        text: 'y',
        open: true,
        due: { date: '2026-02-30', time: null },
      }),
    ).toEqual({ ok: false, code: 'badDue' })
  })

  it('встречные «решить» и «открыть снова» двух машин сходятся на поздней правке целиком', async () => {
    let clock = 1000
    const kit = await commentKit(() => clock)
    const id = await kit.make({ kind: 'comment.create', cardId: kit.cardId, text: 'x', open: true })
    const before = structuredClone(kit.book.get(id)!)

    clock = 2000
    await kit.apply({ kind: 'comment.resolve', id, text: 'here' })

    // Другая машина в то же время решила и тут же открыла снова - позже этой.
    const later = (ms: number) => `${ms.toString(36).padStart(9, '0')}.0000.zzzzzzzz`
    const remote = {
      ...before,
      fields: {
        ...before.fields,
        status: ['open', later(3000)] as [unknown, string],
        resolution: [null, later(3000)] as [unknown, string],
      },
    }

    kit.book.absorb([{ id, rev: 1, text: JSON.stringify({ k: remote.kind, f: remote.fields }) }])

    expect((await kit.service.comments(PLACE, kit.cardId))?.[0]).toMatchObject({
      status: 'open',
      resolution: null,
    })
  })
})
