import { chmod, readFile, writeFile } from 'node:fs/promises'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { AttachmentShelf } from './attachment-shelf'
import { PROJECT, shelfKit } from './__fixtures__/shelf-kit'

// Файл уходит людям только копией с полки: её проверил другой ИИ и увидел человек (ADR 0302).

let kit: Awaited<ReturnType<typeof shelfKit>>

beforeEach(async () => {
  kit = await shelfKit()
})

afterEach(() => kit.dispose())

const check = (path: string, what = 'Invoice MZ4', recipient = 'Vlad', chat = 'chat') =>
  kit.desk(chat).check(path, what, recipient, undefined)

const REFUSAL = { text: '', output: { ok: false, seen: 'It is MZ3', problem: 'Wrong month.' } }

describe('проверка файла', () => {
  it('на полке - копия: оригинал переписали, а приложится то, что проверили', async () => {
    const source = await kit.file('invoice.txt', 'December')
    const entry = await check(source)

    await writeFile(source, 'November')

    expect(entry).toMatchObject({ status: 'ready', name: 'invoice.txt', verdict: 'Invoice MZ4' })
    expect(await readFile(kit.desk().pathOf(entry), 'utf8')).toBe('December')
    await expect(kit.desk().take([entry.id])).resolves.toHaveLength(1)
  })

  it('проверяющий видит слова ИИ и текст файла, а разговора не видит', async () => {
    await check(await kit.file('invoice.txt', 'Total USD 5,010'), 'December invoice', 'Vlad, Norse')

    const [ask] = kit.world.asked

    expect(ask?.prompt).toContain('December invoice')
    expect(ask?.prompt).toContain('Vlad, Norse')
    expect(ask?.prompt).toContain('Total USD 5,010')
    expect(ask).toMatchObject({ readProject: true, model: 'sonnet' })
  })

  it('не тот файл не прикладывается, и второй раз тем же вопросом не переспросить', async () => {
    kit.world.answer = REFUSAL

    const source = await kit.file('invoice.txt')
    const entry = await check(source)

    kit.world.answer = { text: '', output: { ok: true, seen: '', problem: '' } }

    const again = await check(source)

    expect(again).toMatchObject({ id: entry.id, status: 'refused' })
    expect(kit.world.asked).toHaveLength(1)
    await expect(kit.desk().take([entry.id])).rejects.toThrow(/did not pass the check: Wrong month/)
  })

  it('другому адресату - новая проверка', async () => {
    const source = await kit.file('invoice.txt')
    const first = await check(source)
    const second = await check(source, 'Invoice MZ4', 'Jonathan')

    expect(second.id).not.toBe(first.id)
    expect(kit.world.asked).toHaveLength(2)
  })

  it('человек разрешил сам - файл прикладывается', async () => {
    kit.world.answer = REFUSAL

    const entry = await check(await kit.file('invoice.txt'))
    const card = await kit.service.allow(entry.id)

    expect(card).toMatchObject({ status: 'ready', isAllowedByPerson: true })
    await expect(kit.desk().take([entry.id])).resolves.toHaveLength(1)
  })

  it('проверяющий не ответил - файл непроверен, следующий раз спрашивается снова', async () => {
    kit.world.answer = { error: 'usage limit' }

    const source = await kit.file('invoice.txt')

    await expect(check(source)).resolves.toMatchObject({ status: 'unchecked' })

    kit.world.answer = { text: '', output: { ok: true, seen: 'Invoice', problem: '' } }
    await expect(check(source)).resolves.toMatchObject({ status: 'ready' })
  })

  it('ключи и пароли полка не берёт, и на диске копии не остаётся', async () => {
    kit.world.vault = /s3cret-value/g

    await expect(check(await kit.file('.env'))).rejects.toThrow(/keys or passwords/)
    await expect(
      check(await kit.file('notes.txt', '-----BEGIN OPENSSH PRIVATE KEY-----')),
    ).rejects.toThrow(/private key/)
    await expect(check(await kit.file('config.txt', 'token=s3cret-value'))).rejects.toThrow(/vault/)
    expect(kit.desk().list()).toHaveLength(0)
    expect(kit.world.asked).toHaveLength(0)
  })

  it('копию подменили на диске - не прикладывается', async () => {
    const entry = await check(await kit.file('invoice.txt'))
    const copy = kit.desk().pathOf(entry)

    await chmod(copy, 0o600)
    await writeFile(copy, 'other')

    await expect(kit.desk().take([entry.id])).rejects.toThrow(/gone or changed/)
  })

  it('записи переживают перезапуск IDE, а через месяц уходят', async () => {
    const entry = await check(await kit.file('invoice.txt'))
    const day = 24 * 60 * 60 * 1000
    const dir = `${kit.dir}/attachments`

    expect((await AttachmentShelf.open(dir, 2_000)).find(entry.id)).not.toBeNull()
    expect((await AttachmentShelf.open(dir, 32 * day)).find(entry.id)).toBeNull()
  })
})

describe('удалённый чат', () => {
  it('уносит свои копии, чужие остаются', async () => {
    const mine = await check(await kit.file('a.txt'))
    const other = await check(await kit.file('b.txt'), 'Report', 'Ana', 'other')

    await kit.shelf.forget(['chat'])

    expect(kit.shelf.find(mine.id)).toBeNull()
    await expect(readFile(kit.shelf.pathOf(mine))).rejects.toThrow()
    expect(kit.shelf.find(other.id)).not.toBeNull()
  })
})

describe('что можно приложить и отправить', () => {
  it('только с полки; имя, id и ссылка называют один файл', async () => {
    const source = await kit.file('invoice.txt')

    await expect(kit.desk().take([source])).rejects.toThrow(/not on the shelf/)

    const entry = await check(source)

    for (const name of [entry.id, `aw://attachment/${entry.id}`, 'invoice.txt']) {
      expect((await kit.desk().take([name]))[0]?.id).toBe(entry.id)
    }
  })

  it('сообщение с файлом - только после слов человека, который видел карточку', async () => {
    kit.world.lastWord = 500

    const entry = await check(await kit.file('invoice.txt'))

    await expect(kit.desk().takeApproved([entry.id])).rejects.toThrow(/has not seen invoice.txt/)

    kit.world.lastWord = 2_000

    await expect(kit.desk().takeApproved([entry.id])).resolves.toHaveLength(1)
    await expect(kit.desk('other').takeApproved([entry.id])).rejects.toThrow(/another chat/)
  })

  it('в прогоне без человека карточку ждать не от кого', async () => {
    const entry = await check(await kit.file('invoice.txt'))

    await expect(kit.desk().takeApproved([entry.id])).resolves.toHaveLength(1)
  })

  it('в чужом чате карточка встаёт заново, и «отправь» считается после неё', async () => {
    const source = await kit.file('invoice.txt')
    const entry = await check(source)

    kit.world.now = 3_000
    kit.world.lastWord = 2_000

    const here = await check(source, 'Invoice MZ4', 'Vlad', 'other')

    expect(here).toMatchObject({ id: entry.id, conversationId: 'other', shownAt: 3_000 })
    await expect(kit.desk('other').takeApproved([entry.id])).rejects.toThrow(/has not seen/)
  })

  it('вставка: файл или картинка в буфере - отказ, текст и проверенная копия - можно', async () => {
    const source = await kit.file('invoice.txt')

    expect(await kit.desk().pasteRefusal()).toBeNull()

    kit.world.clipboard = { files: [source], image: false }
    expect(await kit.desk().pasteRefusal()).toMatch(/invoice.txt/)

    kit.world.clipboard = { files: [], image: true }
    expect(await kit.desk().pasteRefusal()).toMatch(/a picture/)

    kit.world.clipboard = { files: [kit.desk().pathOf(await check(source))], image: false }
    expect(await kit.desk().pasteRefusal()).toBeNull()
  })

  it('чужой коннектор берёт файл только с полки; текст и сохранение не трогаются', async () => {
    const desk = kit.desk()
    const source = await kit.file('invoice.txt')
    const upload = (paths: string[]) => desk.refuseForeign('browser_file_upload', { paths })

    expect(await upload([source])).toMatch(/not a checked file/)
    expect(await desk.refuseForeign('send_message', { text: `See ${source}` })).toBeNull()
    expect(await desk.refuseForeign('take_screenshot', { filename: source })).toBeNull()
    expect(
      await desk.refuseForeign('browser_run_code', { code: "page.setInputFiles('#f', 'a')" }),
    ).toMatch(/would attach files by itself/)
    expect(await upload([desk.pathOf(await check(source))])).toBeNull()
  })
})

describe('замок проекта', () => {
  it('держит только закрытые проекты и помнит их', async () => {
    expect(kit.link.deskFor({ projectPath: '/work/other', conversationId: 'chat' })).toBeNull()
    expect(kit.guard.covers(PROJECT)).toBe(true)
    expect(await kit.guard.set(PROJECT, true)).toBe(false)
    await kit.guard.set(PROJECT, false)
    expect(kit.guard.value).toEqual({ projects: [] })
  })

  it('проверка ещё не поднялась - в закрытом проекте файлы не прикладываются', async () => {
    kit.link.service = null

    await expect(kit.desk().take(['any'])).rejects.toThrow(/starting or closing/)
  })
})
