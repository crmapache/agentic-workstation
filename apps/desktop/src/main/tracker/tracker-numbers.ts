import { stampsOf } from '../cloud/sync-records'
import type { TrackerBook } from './tracker-book'
import type { TrackerRecord } from './tracker-records'
import { isAlive, numberOf } from './tracker-records'

/**
 * Номер карточки (ADR 0229): один счёт на все проекты аккаунта, чтобы карточку узнавали по номеру
 * в любом проекте и в любом чате. Номер - поле записи, едет в облако вместе с карточкой. Новый -
 * на один больше самого большого у всех карточек, и у удалённых тоже: удаление - отметка, запись
 * остаётся, поэтому номер не достаётся второй карточке и после удаления. Две машины без связи
 * могут выдать один номер двум карточкам; это, а ещё карточки без номера (созданные до номеров
 * или прежней версией IDE) сводит healNumbers после сверки с облаком.
 */

/** Номер из записи: целое больше нуля, иначе номера нет. */
export const cardNumberOf = (record: TrackerRecord): number | null => {
  const value = numberOf(record, 'number')

  return value !== null && Number.isInteger(value) && value > 0 ? value : null
}

/** Следующий свободный номер: на один больше самого большого у всех карточек, и удалённых. */
export const nextCardNumber = (records: Iterable<TrackerRecord>): number => {
  let top = 0

  for (const record of records) {
    const number = record.kind === 'card' ? cardNumberOf(record) : null

    if (number !== null && number > top) top = number
  }

  return top + 1
}

/** Когда записали номер: отметка часов его поля. Раньше записанный номер остаётся у карточки. */
const numberStamp = (record: TrackerRecord): string => record.fields.number?.[1] ?? ''

/** Когда карточку завели: самая ранняя отметка её полей - при создании их пишут все разом. */
const createdStamp = (record: TrackerRecord): string =>
  stampsOf(record).reduce((first, stamp) => (first === '' || stamp < first ? stamp : first), '')

const byStampThenId =
  (stampOf: (record: TrackerRecord) => string) => (a: TrackerRecord, b: TrackerRecord) => {
    const left = stampOf(a)
    const right = stampOf(b)

    if (left !== right) return left < right ? -1 : 1

    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  }

/**
 * Живая карточка с этим номером (ИИ ищет её по «#412» из чата); null - такой нет. Пока номер у двух
 * карточек (до healNumbers) - та, у кого он останется.
 */
export const cardWithNumber = (records: Iterable<TrackerRecord>, number: number): string | null =>
  [...records]
    .filter(
      (record) => record.kind === 'card' && isAlive(record) && cardNumberOf(record) === number,
    )
    .sort(byStampThenId(numberStamp))[0]?.id ?? null

/**
 * Свести номера карточек. Один номер у нескольких карточек остаётся у той, кому его записали
 * раньше (при равных отметках - у меньшего id), остальные получают новые. Живая карточка без
 * номера получает номер; удалённая без номера ждёт, пока её вернут. Новые номера раздаются по
 * порядку создания карточек: у старых номера меньше. Карточка, оставленная только на этом
 * компьютере (ADR 0276), уступает номер карточке аккаунта: о ней другие машины не знают. Правило одно на всех машинах, поэтому две
 * машины с одними записями раздают одни и те же номера и не спорят. Возвращает, поменялось ли
 * что-то.
 */
export const healNumbers = (book: TrackerBook): boolean => {
  const cards = book
    .records()
    .filter((record) => record.kind === 'card')
    .sort(byStampThenId(numberStamp))
    .sort((a, b) => Number(book.isLocal(a.id)) - Number(book.isLocal(b.id)))
  const taken = new Set<number>()
  const waiting: TrackerRecord[] = []

  for (const card of cards) {
    const number = cardNumberOf(card)

    if (number === null) {
      if (isAlive(card)) waiting.push(card)
    } else if (taken.has(number)) {
      waiting.push(card)
    } else {
      taken.add(number)
    }
  }

  if (waiting.length === 0) return false

  let next = nextCardNumber(cards)

  for (const card of waiting.sort(byStampThenId(createdStamp))) {
    book.write(card.id, { number: next }, true)
    next += 1
  }

  book.commit()

  return true
}
