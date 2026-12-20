import type { InboxItem, InboxKind, InboxAction, InboxItemState } from './inbox'
import { outcomeOf, inboxStateOf } from './inbox'
import { inertTags } from './inert-tags'
import { localIso } from './local-time'
import { wordOf, BUTTON_WORDS, REASON_WORDS, FAILURE_WORDS } from './notice-words'

/**
 * Уведомление словами для модели (ADR 0256): одно и то же в чипе, который человек кладёт в чат, и
 * в ответе get_notification - иначе снимок и свежее расходились бы полями, а правило «слов кнопки
 * не отдавать» держалось бы в двух местах.
 */

/** Проект уведомления: имя, как во вкладке, и папка. null - ничьё (календарь, напоминание себе). */
export type NoticeProject = { name: string; path: string }

/** Кнопка для модели - подписью; opens - куда ведёт кнопка open: адрес, карточка или путь. */
export type NoticeButtonFact = { label: string; opens?: string }

export type NoticeFacts = {
  kind: InboxKind
  title: string
  project?: string
  /** От кого: задание, чат или имя, которым подписано. */
  from: string
  /** Когда показано; ещё не показано - вместо него scheduledFor. */
  shownAt?: string
  scheduledFor?: string
  state: InboxItemState
  closedAt?: string
  closedBy?: string
  buttons: NoticeButtonFact[]
  /** Суть целиком. */
  text: string
}

/**
 * Теги, которыми IDE и CLI подписывают, чьи слова внутри. В тексте уведомления бывает письмо
 * чужого человека, и такой тег в нём - подделка или случайность: гасится. Служебные вставки
 * (`system-reminder`, `task-notification`) лента ещё и вырезает - вместе с остатком чипа.
 */
const FRAME_TAGS = [
  'ide-notification',
  'tracker-card',
  'tracker-group',
  'calendar-overlap',
  'person-words',
  'agent-words',
  'check-output',
  'system-reminder',
  'task-notification',
  'command-name',
  'command-message',
]

const quiet = (text: string): string => inertTags(text, FRAME_TAGS).trim()

/** Строка факта: перевод строки внутри заголовка или подписи подделал бы соседнюю строку. */
const line = (text: string): string => quiet(text.replace(/\s+/g, ' '))

const buttonLabel = (action: InboxAction): string => line(action.label) || BUTTON_WORDS[action.kind]

/**
 * Кнопка подписью, у open - ещё и цель. Слова, которые несут run (`InboxRunTarget.text`) и reply
 * (value), сюда не попадают: нажатие - слова человека и одобрение отправки (ADR 0240, 0243), а в
 * чужом чате они читались бы как уже сказанные.
 */
const buttonFact = (action: InboxAction): NoticeButtonFact => ({
  label: buttonLabel(action),
  ...(action.kind === 'open' && action.value && { opens: line(action.value) }),
})

const fromOf = ({ origin, source }: InboxItem): string => {
  const name = line(source)
  const named = name ? ` "${name}"` : ''

  if (origin.kind === 'task') return `scheduled task${named}`
  if (origin.kind === 'chat') return `chat${named} (${origin.provider})`

  return name || 'Agentic Workstation'
}

const CLOSED_WORDS = {
  dismissed: 'the person dismissed it',
  withdrawn: 'withdrawn: it is no longer asked, nobody answered it',
  cancelled: 'cancelled by the AI that posted it',
  answered: 'the person answered it',
} as const

/** Чем закрыто: нажатая кнопка - названа, ответ на вопрос - словами ответа. */
const closedBy = (item: InboxItem): string => {
  const outcome = outcomeOf(item)

  if (outcome.kind === 'word') return CLOSED_WORDS[outcome.key]
  if (outcome.kind === 'action') return `the person pressed "${BUTTON_WORDS[outcome.key]}"`

  const said = line(outcome.text)

  if (!said) return 'closed'

  return item.kind === 'question' ? `the person answered "${said}"` : `the person pressed "${said}"`
}

/** Вопросы прогона с вариантами: без вариантов не понять, из чего человек выбирал. */
const questionsText = (item: InboxItem): string =>
  item.questions
    .map(({ question, header, options, multiSelect }) =>
      [
        `${header ? `${header}: ` : ''}${question}${multiSelect ? ' (several answers allowed)' : ''}`,
        ...options.map(({ label, description }) =>
          description ? `- ${label}: ${description}` : `- ${label}`,
        ),
      ].join('\n'),
    )
    .join('\n\n')

/** Суть целиком: текст и то, что карточка говорит сама - вопросы, что просят разрешить, причина. */
const essenceOf = (item: InboxItem): string => {
  const reason = wordOf(REASON_WORDS, item.reason)?.replace('{{cap}}', item.detail)

  return [
    item.kind === 'failure' && (wordOf(FAILURE_WORDS, item.reason) ?? 'The run failed.'),
    item.kind === 'permission' &&
      `Wants to use ${item.tool}${item.detail ? `:\n${item.detail}` : '.'}`,
    item.body,
    questionsText(item),
    item.kind === 'failure' ? item.detail : reason,
  ]
    .filter((part): part is string => Boolean(part))
    .map(quiet)
    .join('\n\n')
}

export const noticeFacts = (item: InboxItem, project: NoticeProject | null): NoticeFacts => ({
  kind: item.kind,
  title: line(item.title),
  ...(project && { project: `${line(project.name)} (${line(project.path)})` }),
  from: fromOf(item),
  ...(item.arrivedAt
    ? { shownAt: localIso(item.arrivedAt) }
    : { scheduledFor: localIso(item.deliverAt) }),
  state: inboxStateOf(item),
  ...(item.doneAt && { closedAt: localIso(item.doneAt), closedBy: closedBy(item) }),
  buttons: item.actions.map(buttonFact),
  text: essenceOf(item),
})
