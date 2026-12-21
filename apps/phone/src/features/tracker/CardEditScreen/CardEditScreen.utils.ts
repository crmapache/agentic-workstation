import type { CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import type { TrackerCardWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import type { CardForm, CardExact, CardPriority } from './CardEditScreen.types'

type Fields = Extract<CommandArgs<'tracker.apply'>['op'], { kind: 'card.update' }>['fields']

/** Все тексты правятся: у новой карточки и у IDE, что не говорит, какие доехали ровно. */
export const ALL_EXACT: CardExact = { title: true, subtitle: true, description: true }

export const PRIORITIES: readonly CardPriority[] = [1, 2, 3, 4]

const priorityOf = (value: number): CardPriority => PRIORITIES.find((one) => one === value) ?? 4

/** Форма из карточки; новой - пустая, без приоритета. */
export const formOf = (card: TrackerCardWire | null): CardForm => ({
  title: card?.title ?? '',
  subtitle: card?.subtitle ?? '',
  description: card?.description ?? '',
  date: card?.due?.date ?? '',
  time: card?.due?.time ?? '',
  priority: priorityOf(card?.priority ?? 4),
  doing: card?.doing ?? false,
})

const dueOf = (form: CardForm) => (form.date ? { date: form.date, time: form.time || null } : null)

const sameDue = (form: CardForm, card: TrackerCardWire) =>
  JSON.stringify(dueOf(form)) === JSON.stringify(card.due ?? null)

/**
 * Что уйдёт в IDE. Новая карточка - всё, что заполнено. Правка - только тронутое: иначе «Save»
 * вернул бы то, что за это время поменяли в окне или ИИ (правило окна, tracker-cloud.md). Текст,
 * доехавший урезанным или с метками папок, не уходит никогда: он затёр бы настоящий. У закрытой
 * карточки (lock) - только тексты и «в работе», остальное IDE всё равно отказала бы.
 */
export const changedFields = (
  form: CardForm,
  card: TrackerCardWire | null,
  exact: CardExact,
): Partial<Fields> => {
  if (!card) {
    return {
      title: form.title.trim(),
      ...(form.subtitle.trim() && { subtitle: form.subtitle.trim() }),
      ...(form.description.trim() && { description: form.description }),
      ...(dueOf(form) && { due: dueOf(form) }),
      ...(form.priority !== 4 && { priority: form.priority }),
      ...(form.doing && { doing: true }),
    }
  }

  const locked = isLocked(card)

  return {
    ...(exact.title && form.title.trim() !== card.title && { title: form.title.trim() }),
    ...(exact.subtitle &&
      form.subtitle.trim() !== card.subtitle && { subtitle: form.subtitle.trim() }),
    ...(exact.description &&
      form.description !== card.description && { description: form.description }),
    ...(!locked && !sameDue(form, card) && { due: dueOf(form) }),
    ...(!locked && form.priority !== card.priority && { priority: form.priority }),
    ...(form.doing !== card.doing && { doing: form.doing }),
  }
}

/** Закрыта на правку, кроме текста и отметок (ADR 0110): сценарий в очереди или сделал её. */
export const isLocked = (card: TrackerCardWire): boolean =>
  card.lock === 'run' || (card.lock === 'done' && card.done)

/** Можно сохранять: у новой есть заголовок, у правки что-то поменялось и заголовок не пуст. */
export const canSave = (form: CardForm, fields: Partial<Fields>, isNew: boolean): boolean =>
  form.title.trim() !== '' && (isNew || Object.keys(fields).length > 0)
