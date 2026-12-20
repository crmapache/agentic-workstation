import { it, expect, describe } from 'vitest'

import { judgeSend } from './send-check'
import type { SendFacts } from './send-check'
import { DraftBook } from './send-drafts'
import { fileNamesIn, checkAttachments } from './send-files'
import { isSendLabel } from './send-labels'
import { newLines, mergeLines, isStateLine, conversationLines } from './send-news'
import { waitSent } from './send-sent'
import { textMismatch, normalizeMessage } from './send-text'

// Проверки перед отправкой сообщения людям (ADR 0240): текст знак в знак, вложения, новое в
// переписке, кнопки отправки по имени.

describe('textMismatch', () => {
  it('пропускает тот же текст с переводами строк Windows, неразрывными пробелами и пробелами в конце строк', () => {
    expect(
      textMismatch('Hola Ana,\n\nnos vemos mañana.', 'Hola\u00A0Ana, \r\n\r\nnos vemos mañana.\n'),
    ).toBeNull()
  })

  it('видит одну другую букву и говорит, где она', () => {
    const text = textMismatch('Pago el lunes.', 'Pago el martes.')

    expect(text).toContain('line 1, character 9')
    expect(text).toContain('"Pago el lunes."')
    expect(text).toContain('"Pago el martes."')
  })

  it('видит потерянную пустую строку между абзацами', () => {
    expect(textMismatch('a\n\nb', 'a\nb')).toContain('line 2, character 1')
  })

  it('пустое поле - отдельной фразой', () => {
    expect(textMismatch('Hi', '')).toBe('The message field is empty: there is nothing to send.')
  })

  it('соединитель эмодзи не выбрасывает: семья не становится тремя людьми', () => {
    expect(normalizeMessage('👨\u200D👩\u200D👧')).toBe('👨\u200D👩\u200D👧')
    expect(textMismatch('👨\u200D👩\u200D👧', '👨👩👧')).not.toBeNull()
  })
})

describe('newLines', () => {
  const before = ['Ana', 'Hola, ¿mañana a las 10?', '10:41', 'Hoy']

  it('новое сообщение - новость, время и «печатает…» - нет', () => {
    const after = [...before, 'Ana is typing…', '2 min ago', 'Mejor a las 11', '10:43']

    expect(newLines(before, after)).toEqual(['Mejor a las 11'])
  })

  it('второе такое же сообщение - тоже новость', () => {
    expect(newLines(['Ok'], ['Ok', 'Ok'])).toEqual(['Ok'])
  })

  it('строки состояния на трёх языках', () => {
    for (const line of [
      'hace 5 minutos',
      'en línea',
      'был(а) в сети вчера в 21:04',
      'печатает…',
      'Delivered',
      'Draft saved',
      '12:04 p. m.',
      'últ. vez hoy a las 9:15',
    ]) {
      expect(isStateLine(line), line).toBe(true)
    }

    expect(isStateLine('Llámame cuando puedas')).toBe(false)
  })

  it('ожидаемые строки (само сообщение, имя вложения) не новость', () => {
    expect(
      newLines([], ['Nos vemos', 'report.pdf 120 KB'], (line) =>
        line !== 'Nos vemos' ? line.includes('report.pdf') : true,
      ),
    ).toEqual([])
  })

  // ADR 0255: счётчик под полем поддержки AWS остановил одобренный ответ.
  it('счётчик и статус на своём месте меняются - не новость', () => {
    const page = ['Reply', 'Maximum 8000 characters (8000 remaining). See the notice', 'Send']

    expect(
      newLines(page, ['Reply', 'Maximum 8000 characters (7445 remaining). See the notice', 'Send']),
    ).toEqual([])
    expect(
      newLines(['Grupo', '3 members', ...before], ['Grupo', '3 members, 1 online', ...before]),
    ).toEqual([])
  })

  it('похожее сообщение внизу, когда старое уехало за верх, - новость', () => {
    expect(newLines(['Ok', ...before], [...before, 'Ok!'])).toEqual(['Ok!'])
    expect(
      newLines(['Ana', 'Son 500 euros', ...before], [...before, 'Ana', 'Son 600 euros']),
    ).toEqual(['Son 600 euros'])
  })

  it('полная отметка времени сообщения - не новость, «5 de mayo» - новость', () => {
    expect(newLines([], ['28 Oct 2026 at 5:52 AM', 'Seen by recipient', '5 de mayo'])).toEqual([
      '5 de mayo',
    ])
  })

  it('прочитанное вместе: уехавшее помнится, а второе такое же сообщение остаётся новостью', () => {
    const read = mergeLines(['Hola', 'Ok'], ['Ok', 'Vale'])

    expect(read).toEqual(['Hola', 'Ok', 'Vale'])
    expect(newLines(read, ['Ok', 'Vale', 'Ok'])).toEqual(['Ok'])
    expect(newLines(read, ['Hola', 'Ok', 'Vale'])).toEqual([])
  })

  it('строки переписки - без пустых и с сжатыми пробелами', () => {
    expect(conversationLines('  a   b \n\n c ')).toEqual(['a b', 'c'])
  })
})

describe('вложения', () => {
  it('находит имена со словами перед ними и с пробелами внутри', () => {
    expect(fileNamesIn('Remove Q3 report.pdf\n120 KB\nphoto.JPG')).toEqual([
      'Remove Q3 report.pdf',
      'photo.JPG',
    ])
  })

  it('ровно одобренное - ничего не пропало и лишнего нет', () => {
    expect(
      checkAttachments(['/Users/me/Q3 report.pdf'], ['Remove Q3 report.pdf', 'Q3 report.pdf']),
    ).toEqual({ missing: [], extra: [] })
  })

  it('старая версия под другим именем и лишний файл - видны', () => {
    expect(checkAttachments(['report-v2.pdf'], ['report-v1.pdf', 'notes.txt'])).toEqual({
      missing: ['report-v2.pdf'],
      extra: ['report-v1.pdf', 'notes.txt'],
    })
  })

  it('«old-report.pdf» не сходит за «report.pdf»', () => {
    expect(checkAttachments(['report.pdf'], ['old-report.pdf']).missing).toEqual(['report.pdf'])
  })
})

describe('isSendLabel', () => {
  it('кнопки отправки с подсказкой клавиш', () => {
    for (const name of [
      'Send',
      'Send \u202A(⌘Enter)\u202C',
      'Send (Ctrl+Enter)',
      'Enviar',
      'Отправить',
      'Reply',
      'Comment',
      'Responder',
    ]) {
      expect(isSendLabel(name), name).toBe(true)
    }
  })

  it('похожие, но не отправка', () => {
    for (const name of [
      'Send feedback',
      'Sending options',
      'Sender',
      'Submit',
      'Replying to Ana',
    ]) {
      expect(isSendLabel(name), name).toBe(false)
    }
  })
})

describe('черновики', () => {
  it('сообщение находит свой черновик, а не набор имени в поиске', () => {
    const book = new DraftBook()

    book.open({ place: 'Telegram', typed: ['Ana'], lines: ['Chats'] })
    const mine = book.open({ place: 'Telegram', typed: ['Hola Ana,\n\n¿vienes?'], lines: ['Hoy'] })

    book.open({ place: 'Slack', typed: ['Hola Ana,\n\n¿vienes?'], lines: ['general'] })

    expect(book.find('Hola Ana,\n\n¿vienes?', 'Telegram')).toBe(mine)

    book.close(mine)
    expect(book.find('¿Otra cosa?', 'Telegram')).toBeNull()
  })

  it('два начатых сообщения одного приложения помнят каждое свою переписку', () => {
    const book = new DraftBook()
    const toAna = book.open({ place: 'Telegram', typed: ['Para Ana'], lines: ['Ana'] })
    const toBea = book.open({ place: 'Telegram', typed: ['Para Bea'], lines: ['Bea'] })

    expect(book.find('Para Ana', 'Telegram')).toBe(toAna)
    expect(book.find('Para Bea', 'Telegram')).toBe(toBea)
  })

  it('поле пустеет не сразу - ждём; не опустело - сказать', async () => {
    let looks = 0

    expect(
      await waitSent(
        () => (looks += 1) < 5,
        () => Promise.resolve(),
      ),
    ).toBe(true)
    expect(
      await waitSent(
        () => true,
        () => Promise.resolve(),
      ),
    ).toBe(false)
  })
})

describe('judgeSend', () => {
  const facts: SendFacts = {
    approved: 'Hola Ana,\n\nmañana a las 11 me va bien.',
    field: 'Hola Ana,\n\nmañana a las 11 me va bien.',
    files: [],
    shownFiles: [],
    unnamedPreviews: 0,
    before: ['Ana', 'Hola, ¿mañana a las 10?', '10:41'],
    after: ['Ana', 'Hola, ¿mañana a las 10?', '10:41'],
  }

  it('всё сходится - можно', () => {
    expect(judgeSend(facts)).toEqual({ ok: true })
  })

  it('текст разошёлся - нельзя, и это не новость', () => {
    const verdict = judgeSend({ ...facts, field: 'Hola Ana,\nmañana a las 11 me va bien.' })

    expect(verdict.ok).toBe(false)
    expect(verdict.ok === false && verdict.isNews).toBe(false)
  })

  it('лишнее вложение - нельзя', () => {
    const verdict = judgeSend({ ...facts, shownFiles: ['contract-old.pdf'] })

    expect(verdict.ok === false && verdict.reason).toContain('contract-old.pdf')
  })

  it('пришло новое сообщение - нельзя, с его текстом', () => {
    const verdict = judgeSend({
      ...facts,
      after: [...facts.after, 'Ana', 'Mejor el jueves', '10:44'],
    })

    expect(verdict.ok).toBe(false)
    expect(verdict.ok === false && verdict.isNews).toBe(true)
    expect(verdict.ok === false && verdict.reason).toContain('> Mejor el jueves')
  })

  it('переписка до набора неизвестна - нельзя, модель смотрит сама, человека не спрашивает', () => {
    const verdict = judgeSend({ ...facts, before: null })

    expect(verdict.ok === false && verdict.isNews).toBe(true)
    expect(verdict.ok === false && verdict.reason).toContain("don't ask the user")
  })

  it('карточка одобренного вложения у поля - не новость', () => {
    expect(
      judgeSend({
        ...facts,
        files: ['/tmp/plan.pdf'],
        shownFiles: ['plan.pdf'],
        after: [...facts.after, 'plan.pdf', '84 KB'],
      }),
    ).toEqual({ ok: true })
  })
})
