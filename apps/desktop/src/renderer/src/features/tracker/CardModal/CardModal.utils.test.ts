import { it, expect, describe } from 'vitest'

import {
  everyOf,
  menuRule,
  presetOf,
  sameRepeat,
  autoRunHint,
  presetRepeat,
  startWeekdays,
  cardModalTitleKey,
  descriptionBlocks,
  descriptionPieces,
} from './CardModal.utils'

describe('пресеты повтора', () => {
  it('правило пресета от дня срока и пресет обратно', () => {
    // 20 ноября 2026 - пятница.
    expect(presetRepeat('weekly', '2026-11-20')).toEqual({
      every: 1,
      unit: 'week',
      weekdays: [5],
      start: '2026-11-20',
      fromDone: false,
    })
    expect(presetOf(presetRepeat('weekdays', '2026-11-20'), '2026-11-23')).toBe('weekdays')
    expect(presetOf(presetRepeat('monthly', '2026-11-20'), '2026-11-20')).toBe('monthly')
    // Месяц от другого числа - уже не «Every month on the 23rd» этого срока.
    expect(presetOf(presetRepeat('monthly', '2026-11-20'), '2026-11-23')).toBeNull()
    expect(presetOf({ ...presetRepeat('daily', '2026-11-20'), every: 2 }, '2026-11-20')).toBeNull()
    // «Каждый понедельник» с началом в среду - всё ещё недельный пресет, а не своё правило.
    expect(presetOf({ ...presetRepeat('weekly', '2026-11-18'), weekdays: [1] }, '2026-11-18')).toBe(
      'weekly',
    )
  })

  it('одно ли правило и дни недели начала', () => {
    expect(
      sameRepeat(presetRepeat('daily', '2026-11-20'), presetRepeat('daily', '2026-12-01')),
    ).toBe(true)
    expect(
      sameRepeat(presetRepeat('yearly', '2026-11-20'), presetRepeat('yearly', '2026-12-01')),
    ).toBe(false)
    expect(startWeekdays(presetRepeat('daily', '2026-11-22'))).toEqual([7])
  })

  it('пункт текущего пресета держит начало правила, а не число нынешнего срока', () => {
    const on31st = presetRepeat('monthly', '2027-01-31')
    const kept = { preset: 'monthly' as const, repeat: on31st }

    // Срок уехал на 28 февраля: «тот же» пункт меню - всё ещё правило на 31-е.
    expect(menuRule('monthly', kept, '2027-02-28')).toBe(on31st)
    expect(menuRule('yearly', kept, '2027-02-28').start).toBe('2027-02-28')
  })

  it('каждые N из поля', () => {
    expect(['3', ' 12 ', '0', '1.5', 'x', '1000'].map(everyOf)).toEqual([
      3,
      12,
      null,
      null,
      null,
      null,
    ])
  })

  it('подсказка запуска в срок по порядку важности', () => {
    const base = { hasDue: true, failed: false, done: false, sent: false, passed: false }

    expect(autoRunHint({ ...base, hasDue: false, failed: true })).toBe('needsDue')
    expect(autoRunHint({ ...base, failed: true, done: true })).toBe('failed')
    expect(autoRunHint({ ...base, done: true, passed: true })).toBe('done')
    expect(autoRunHint({ ...base, sent: true, passed: true })).toBe('sent')
    expect(autoRunHint({ ...base, passed: true })).toBe('passed')
    expect(autoRunHint(base)).toBe('hint')
  })
})

describe('описание на чтение - блоками', () => {
  it('абзацы через пустую строку, переносы внутри абзаца остаются', () => {
    expect(descriptionBlocks('Первая строка\nвторая\n\nНовый абзац')).toEqual([
      { kind: 'paragraph', text: 'Первая строка\nвторая' },
      { kind: 'paragraph', text: 'Новый абзац' },
    ])
  })

  it('пункты «- » и «1. » - списками, абзац между ними делит списки', () => {
    expect(
      descriptionBlocks('Осталось:\n- логи;\n- платежи;\n\nПотом:\n1. отчёт\n2. встреча'),
    ).toEqual([
      { kind: 'paragraph', text: 'Осталось:' },
      { kind: 'list', ordered: false, start: 1, items: ['логи;', 'платежи;'] },
      { kind: 'paragraph', text: 'Потом:' },
      { kind: 'list', ordered: true, start: 1, items: ['отчёт', 'встреча'] },
    ])
  })

  it('строка с отступом под пунктом - его продолжение; нумерация со своего числа', () => {
    expect(descriptionBlocks('3. первый\n   ещё строка\n4. второй')).toEqual([
      { kind: 'list', ordered: true, start: 3, items: ['первый\nещё строка', 'второй'] },
    ])
  })

  it('«# » - заголовок; пустое описание - ни одного блока', () => {
    expect(descriptionBlocks('## Итоги\nвсё хорошо')).toEqual([
      { kind: 'heading', text: 'Итоги' },
      { kind: 'paragraph', text: 'всё хорошо' },
    ])
    expect(descriptionBlocks('  \n\n')).toEqual([])
  })
})

describe('цитата и ссылка с подписью (ADR 0237: решение пункта цитирует ответ)', () => {
  it('строки «> » подряд - одной цитатой, дальше обычный абзац', () => {
    expect(descriptionBlocks('> Готово, BIC обновлён\n> проверьте\nСпасибо')).toEqual([
      { kind: 'quote', text: 'Готово, BIC обновлён\nпроверьте' },
      { kind: 'paragraph', text: 'Спасибо' },
    ])
  })

  it('[подпись](адрес) - ссылкой с подписью, рядом голый адрес - ссылкой адресом', () => {
    expect(descriptionPieces('См. [сообщение](https://chat.example/m/7), и https://x.io.')).toEqual(
      [
        { kind: 'text', text: 'См. ' },
        { kind: 'link', text: 'сообщение', href: 'https://chat.example/m/7' },
        { kind: 'text', text: ', и ' },
        { kind: 'link', text: 'https://x.io' },
        { kind: 'text', text: '.' },
      ],
    )
  })
})

describe('строка описания - кусками', () => {
  it('адрес сайта - ссылкой, знаки фразы и непарная скобка после него - текстом', () => {
    expect(
      descriptionPieces('Задача: https://jira.cma.se/browse/BANRESERV-242 (завёл Дима).'),
    ).toEqual([
      { kind: 'text', text: 'Задача: ' },
      { kind: 'link', text: 'https://jira.cma.se/browse/BANRESERV-242' },
      { kind: 'text', text: ' (завёл Дима).' },
    ])
    expect(descriptionPieces('(см. https://wiki.cma.se/display/PG/Banreservas).')).toEqual([
      { kind: 'text', text: '(см. ' },
      { kind: 'link', text: 'https://wiki.cma.se/display/PG/Banreservas' },
      { kind: 'text', text: ').' },
    ])
  })

  it('парная скобка внутри адреса остаётся в нём', () => {
    expect(descriptionPieces('https://en.wikipedia.org/wiki/Bar_(law), дальше')).toEqual([
      { kind: 'link', text: 'https://en.wikipedia.org/wiki/Bar_(law)' },
      { kind: 'text', text: ', дальше' },
    ])
  })

  it('`код` и **жирное**; без разметки - один кусок текста', () => {
    expect(descriptionPieces('Смотри `oc adm top nodes` и **сразу** пиши')).toEqual([
      { kind: 'text', text: 'Смотри ' },
      { kind: 'code', text: 'oc adm top nodes' },
      { kind: 'text', text: ' и ' },
      { kind: 'strong', text: 'сразу' },
      { kind: 'text', text: ' пиши' },
    ])
    expect(descriptionPieces('просто текст')).toEqual([{ kind: 'text', text: 'просто текст' }])
  })
})

describe('заголовок окна карточки', () => {
  it('новая - задача; открытая - чтение или правка', () => {
    expect(cardModalTitleKey({ isNew: true, editing: true })).toBe('tracker.cardModal.newTask')
    expect(cardModalTitleKey({ isNew: false, editing: false })).toBe('tracker.cardModal.edit')
    expect(cardModalTitleKey({ isNew: false, editing: true })).toBe('tracker.cardModal.editing')
  })
})
