/**
 * Кнопки, которые отправляют сообщение людям (ADR 0240): их обычный клик не нажимает - только
 * действие send, которое перед нажатием сверяет текст, вложения и переписку. Узнаются по имени
 * кнопки. Чистые функции - держит тест.
 */

/**
 * Имена кнопок, которые публикуют набранное: «Send», «Enviar», «Отправить», «Reply», «Comment».
 * Обычный клик не жмёт их, только когда рядом набран черновик: «Reply» без набранного открывает
 * поле ответа, «Send» без поля сообщения (приглашение в календаре) - не сообщение с текстом.
 */
const SENDS = [
  'send',
  'send now',
  'send message',
  'send email',
  'send reply',
  'send comment',
  'enviar',
  'enviar ahora',
  'enviar agora',
  'enviar mensaje',
  'enviar mensagem',
  'enviar correo',
  'enviar respuesta',
  'отправить',
  'отправить сейчас',
  'отправить сообщение',
  'отправить письмо',
  'отправить ответ',
  'envoyer',
  'senden',
  'invia',
  'reply',
  'reply all',
  'post',
  'post comment',
  'post reply',
  'comment',
  'add comment',
  'publish',
  'tweet',
  'responder',
  'responder a todos',
  'publicar',
  'comentar',
  'ответить',
  'ответить всем',
  'опубликовать',
  'комментировать',
  'прокомментировать',
  'добавить комментарий',
]

/** Имя кнопки для сравнения: регистр, вид знаков, лишние пробелы не важны. */
const folded = (name: string) => name.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

/** Подсказка сочетания клавиш в имени кнопки: «(⌘Enter)», «Ctrl+Enter», «[Intro]». */
const SHORTCUT_HINT =
  /\(.*?\)|\[.*?\]|\b(?:ctrl|control|cmd|command|alt|option|shift|enter|return|intro)\b|[⌘⌥⇧⌃↵⏎+]/giu

/**
 * Имя - эта фраза, и после неё нет слов, кроме подсказки клавиш: «Send», «Send (⌘Enter)»,
 * «Enviar Ctrl+Enter» - да, «Send feedback» и «Sending options» - нет.
 */
const isPhrase = (name: string, phrase: string): boolean => {
  if (name === phrase) return true

  const rest = name.slice(phrase.length)

  return (
    name.startsWith(phrase) &&
    /^[^\p{L}\p{N}]/u.test(rest) &&
    !/\p{L}/u.test(rest.replace(SHORTCUT_HINT, ''))
  )
}

/** Публикует ли кнопка с таким именем набранное сообщение. */
export const isSendLabel = (name: string): boolean => {
  const label = folded(name)

  return label !== '' && SENDS.some((phrase) => isPhrase(label, phrase))
}

/** Отказ обычному клику по кнопке отправки: сообщение уходит только через send. */
export const sendClickRefused = (label: string): string =>
  `${label} sends a message to other people, so click does not press it. Use the send tool: it checks the field against the text the user approved, the attachments and new messages in the conversation, then presses this button.`

/** Отказ клавише, которая отправила бы набранное в поле сообщения. */
export const sendKeyRefused = (keys: string): string =>
  `${keys} here would send the message in this field to other people. Use the send tool: it checks the field against the text the user approved, the attachments and new messages in the conversation, then sends. A line break is Shift+Enter.`
