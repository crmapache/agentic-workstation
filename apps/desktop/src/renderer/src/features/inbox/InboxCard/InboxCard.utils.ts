import type { InboxItem } from '@shared/inbox'

/**
 * Своя тема уведомления - заголовок, который стоит строкой над сутью. У прогона заголовок - имя
 * задания, оно уже стоит строкой «от кого»; у отчёта и сбоя его нет. Пусто - своей темы нет.
 */
export const subjectOf = (item: InboxItem): string =>
  item.kind === 'report' || item.kind === 'failure' || item.title === item.source ? '' : item.title

/**
 * Кнопки под содержимым: ответ на вопросы рисует свою часть. В окне прогона нет «открыть
 * прогон» - он уже открыт, кнопка только закрыла бы карточку как прочитанную.
 */
export const buttonsOf = (item: InboxItem, inRun = false) =>
  item.actions.filter((one) => one.kind !== 'answer' && !(inRun && one.kind === 'showRun'))
