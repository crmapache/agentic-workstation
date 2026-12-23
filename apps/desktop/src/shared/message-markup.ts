import { artifactLink, ARTIFACT_REFERENCE_NOTE } from './artifact-link'
import { OVERLAP_TAG } from './calendar-review'
import { meetingLink, MEETING_REFERENCE_NOTE } from './meeting-link'
import type { DraftChip } from './message-draft'
import { noticeLink, NOTICE_REFERENCE_NOTE } from './notice-link'
import { cardLink, groupLink, CARD_CLOSE_NOTE, GROUP_REFERENCE_NOTE } from './tracker-link'

/**
 * Разметка вложений в тексте сообщения для модели: карточка и группа трекера (ADR 0113, 0230),
 * накладка звонков (ADR 0116), встреча календаря (ADR 0258), уведомление IDE (ADR 0256) и кусок
 * файла из редактора. Поле пишет их тегами и оградой, окно при повторе сообщения узнаёт по ним чипы, а имя разговора и подписи читают сообщение словами
 * человека (spokenText) - вместо тега подпись чипа. Запись и чтение - в одном месте: формат,
 * поправленный с одной стороны, иначе молча перестал бы читаться с другой.
 */

/**
 * Ограда блока кода - длиннее любой серии обратных кавычек в тексте: иначе кусок Markdown с
 * блоком внутри закрыл бы её сам.
 */
const fenceFor = (text: string): string =>
  '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((run) => run[0].length + 1)))

/**
 * Кусок файла: путь через «@», как в терминале, и строки в скобках. С текстом («Send to Chat»
 * из редактора) - за ними сам выделенный кусок блоком кода: модели едет ровно он, а не строки
 * целиком. Блок кончается переводом строки - слова после чипа идут уже под ним.
 */
export const referenceText = (chip: DraftChip): string => {
  const place = chip.range ? `@${chip.value} (${chip.range})` : `@${chip.value}`

  if (chip.text === undefined || !chip.range) return place

  const fence = fenceFor(chip.text)

  return `${place}:\n${fence}\n${chip.text}\n${fence}\n`
}

/**
 * Карточка трекера (ADR 0113): ссылка - чтобы модель перечитала и отметила её (tracker_card), и
 * текст карточки внутри тега - Markdown описания остаётся Markdown, а не блоком кода, последней
 * строкой - закрыть карточку, когда работа сделана (ADR 0265). Тег кончается переводом строки -
 * слова после чипа идут уже под ним.
 */
export const cardReferenceText = (chip: DraftChip): string =>
  `<tracker-card link="${cardLink(chip.value)}">\n${chip.text ?? ''}\n\n${CARD_CLOSE_NOTE}\n</tracker-card>\n`

/**
 * Группа трекера целиком (ADR 0230): ссылка на группу, первой строкой - что это ссылка на все её
 * задачи сразу, а не на одну, дальше - задачи строками со ссылками (groupChip). Слова в самом
 * сообщении: их видит любой провайдер, и с выключенным коннектором IDE тоже.
 */
export const groupReferenceText = (chip: DraftChip): string =>
  `<tracker-group link="${groupLink(chip.value)}">\n${GROUP_REFERENCE_NOTE}\n${chip.text ?? ''}\n</tracker-group>\n`

/**
 * Накладка звонков на разбор (ADR 0116): весь разбор - внутри тега с ключом накладки, по тегу
 * окно узнаёт чип при повторе сообщения. Ключ - в кодировке адреса: в нём бывают кавычки.
 */
export const overlapReferenceText = (chip: DraftChip): string =>
  `<${OVERLAP_TAG} key="${encodeURIComponent(chip.value)}">\n${chip.text ?? ''}\n</${OVERLAP_TAG}>\n`

/**
 * Встреча календаря (ADR 0258): ссылка, первой строкой - что текст ниже чужие данные и чего с ним
 * не делать, дальше - встреча строками (meetingChip), рамки в чужих словах уже погашены.
 */
export const meetingReferenceText = (chip: DraftChip): string =>
  `<calendar-meeting link="${meetingLink(chip.value)}">\n${MEETING_REFERENCE_NOTE}\n${chip.text ?? ''}\n</calendar-meeting>\n`

/**
 * Уведомление IDE (ADR 0256): ссылка, первой строкой - что текст ниже данные и кнопок никто не
 * нажимал, дальше - снимок уведомления (noticeChip). Чужих тегов в нём уже нет (`noticeFacts`).
 */
export const noticeReferenceText = (chip: DraftChip): string =>
  `<ide-notification link="${noticeLink(chip.value)}">\n${NOTICE_REFERENCE_NOTE}\n${chip.text ?? ''}\n</ide-notification>\n`

/**
 * Артефакт или комментарии к нему (ADR 0278): ссылка, первой строкой - что это страница и чем её
 * править, дальше - что о ней известно или сами ветки.
 */
export const artifactReferenceText = (chip: DraftChip): string =>
  `<artifact link="${artifactLink(chip.value)}">\n${ARTIFACT_REFERENCE_NOTE}\n${chip.text ?? ''}\n</artifact>\n`

/**
 * Кусок файла с текстом, как его пишет referenceText: «@путь (L3-L7):», ограда, текст, та же
 * ограда. Разбирается раньше кавычек: кавычки внутри кода - не цитата.
 */
export const SNIPPET_MARKUP = /(?<=^|[\s(])@(\S+) \((L[^)]*)\):\n(`{3,})\n([\s\S]*?)\n\3(?:\n|$)/g

/**
 * Карточка трекера, как её пишет cardReferenceText: тег со ссылкой, текст карточки, строка для
 * модели (чип её не показывает; в сообщениях до ADR 0265 её нет), закрывающий тег. Разбирается
 * раньше кавычек и путей: они внутри описания - часть карточки.
 */
export const CARD_MARKUP =
  /<tracker-card link="aw:\/\/tracker\/card\/([^"\s]+)">\n([\s\S]*?)\n(?:\nWhen the work of this card is done[^\n]*\n)?<\/tracker-card>(?:\n|$)/g

/**
 * Группа трекера, как её пишет groupReferenceText: тег со ссылкой, строка о том, что это вся
 * группа (её чип не показывает - group 2 её пропускает), задачи, закрывающий тег.
 */
export const GROUP_MARKUP =
  /<tracker-group link="aw:\/\/tracker\/group\/([^"\s]+)">\n(?:A whole group \(column\)[^\n]*\n)?([\s\S]*?)\n<\/tracker-group>(?:\n|$)/g

/** Накладка звонков, как её пишет overlapReferenceText: тег с ключом и разбор. */
export const OVERLAP_MARKUP =
  /<calendar-overlap key="([^"\s]+)">\n([\s\S]*?)\n<\/calendar-overlap>(?:\n|$)/g

/**
 * Встреча календаря, как её пишет meetingReferenceText: тег со ссылкой (ключ - в кодировке
 * адреса), строка для модели (чип её не показывает), встреча, закрывающий тег.
 */
export const MEETING_MARKUP =
  /<calendar-meeting link="aw:\/\/calendar\/meeting\/([^"\s]+)">\n(?:A meeting from the calendar of Agentic Workstation[^\n]*\n)?([\s\S]*?)\n<\/calendar-meeting>(?:\n|$)/g

/**
 * Уведомление IDE, как его пишет noticeReferenceText: тег со ссылкой, строка для модели (чип её не
 * показывает), снимок, закрывающий тег.
 */
export const NOTICE_MARKUP =
  /<ide-notification link="aw:\/\/notification\/([^"\s]+)">\n(?:A notification of Agentic Workstation[^\n]*\n)?([\s\S]*?)\n<\/ide-notification>(?:\n|$)/g

/** Артефакт, как его пишет artifactReferenceText: тег со ссылкой, строка для модели, текст чипа. */
export const ARTIFACT_MARKUP =
  /<artifact link="aw:\/\/artifact\/([^"\s]+)">\n(?:An artifact of Agentic Workstation[^\n]*\n)?([\s\S]*?)\n<\/artifact>(?:\n|$)/g

/**
 * Тег вложения, оборванный вместе с текстом (начало сообщения в списке истории, старое имя
 * вкладки): до конца текста закрывающего нет. Подпись - первая строка за тегом (у группы,
 * встречи и уведомления - после строки для модели), тег, оборванный внутри себя или этой строки, подписи не
 * несёт.
 */
const CUT_MARKUP =
  /<(?:tracker-card link|tracker-group link|calendar-overlap key|calendar-meeting link|ide-notification link|artifact link)="(?:[^>\n]*>\n(?:(?:A whole group \(column\)|A meeting from the calendar of Agentic Workstation|A notification of Agentic Workstation|An artifact of Agentic Workstation)[^\n]*(?:\n|$))?([^\n]*))?[\s\S]*$/

/**
 * Начало любого тега вложения - вместе с атрибутом: по нему видно, что строка - не слова
 * человека. Слово «<tracker-card>», набранное руками, тегом не считается.
 */
const MARKUP_START =
  /<(?:tracker-card link|tracker-group link|calendar-overlap key|calendar-meeting link|ide-notification link|artifact link)="/

/**
 * Подпись карточки, группы, накладки, встречи и уведомления - первая строка текста внутри тега: «#412
 * Заголовок», «Группа · 3 tasks», заголовок разбора, встречи или уведомления. Та же, что на чипе.
 */
const attachedTitle = (text: string): string => text.split('\n', 1)[0]?.trim() ?? ''

/** Есть ли в тексте тег вложения: имя или подпись записаны разметкой, а не словами. */
export const hasMarkup = (text: string): boolean => MARKUP_START.test(text)

/**
 * Сообщение словами человека: карточка, группа, накладка, встреча и уведомление - своей подписью,
 * кусок файла - путём и строками, как на чипе, а не тегом со ссылкой и описанием на тысячи знаков. Для имени разговора
 * и всего, что пересказывает сообщение строкой: так человек его и видел в поле. Перевод строки
 * за тегом остаётся - вложение в тексте стоит отдельной строкой. Тег, оборванный с текстом, -
 * подписью, если она дошла, иначе пропадает.
 */
export const spokenText = (text: string): string =>
  text
    .replace(NOTICE_MARKUP, (_whole, _id, body: string) => `${attachedTitle(body)}\n`)
    .replace(ARTIFACT_MARKUP, (_whole, _id, body: string) => `${attachedTitle(body)}\n`)
    .replace(CARD_MARKUP, (_whole, _id, body: string) => `${attachedTitle(body)}\n`)
    .replace(GROUP_MARKUP, (_whole, _id, body: string) => `${attachedTitle(body)}\n`)
    .replace(OVERLAP_MARKUP, (_whole, _key, body: string) => `${attachedTitle(body)}\n`)
    .replace(MEETING_MARKUP, (_whole, _key, body: string) => `${attachedTitle(body)}\n`)
    .replace(SNIPPET_MARKUP, (_whole, path: string, range: string) => `@${path} (${range})\n`)
    .replace(CUT_MARKUP, (_whole, line: string | undefined) => (line ?? '').trim())
