import { inertTags } from '@shared/inert-tags'
import { CHECK_SLOT } from '@shared/tasks'
import type { TaskTrigger } from '@shared/tasks'

/**
 * Слова, которыми IDE говорит с моделью прогона задания: брифинг (`--append-system-prompt`,
 * одной строкой без кавычек) и сообщения поверх разговора. По-английски: это слова модели, а
 * не интерфейс человека.
 */

const when = (at: number) =>
  new Date(at).toLocaleString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

const TRIGGER_NOTES: Record<TaskTrigger, (due: number) => string> = {
  schedule: () => 'It started on its schedule.',
  catchUp: (due) =>
    `It was due ${when(due)}, but the computer was asleep or the IDE was closed then, so it runs now to catch up.`,
  manual: () => 'The person started it by hand.',
  reply: () => 'It continues an earlier run of this task.',
}

/** Брифинг прогона: кто ты, что человек не смотрит, как его позвать и чем закончить. */
export const taskBriefing = (name: string, trigger: TaskTrigger, due: number, now: number) =>
  [
    `You are running the scheduled task «${name}» in Agentic Workstation, ${when(now)}.`,
    TRIGGER_NOTES[trigger](due),
    'Nobody watches this conversation live.',
    'If you need a decision from the person, ask with AskUserQuestion: the question reaches them as a notification with buttons, and the run waits for the answer.',
    'To give them something to act on (open a file, a link, a choice that continues this conversation), use the notify tool of the notifications server; set the at argument for a reminder later.',
    'End with a short report in the language of the task: what you did, the result, and anything that needs their attention. It is shown as the run report.',
  ]
    .join(' ')
    .replace(/[\n\r"]/g, ' ')

/** Человек нажал кнопку уведомления, которое прислал этот разговор. */
export const pressedNote = (title: string, label: string, said: string) =>
  [
    `The person pressed «${label}» on your notification «${title}».`,
    said.trim() ? `They wrote: ${said.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n')

/**
 * Человек нажал кнопку run уведомления (ADR 0243): что за кнопка, что на ней написано (слова
 * модели, которую человек этим нажатием одобрил) и что он дописал сам.
 */
export const runPressNote = (title: string, label: string, carried: string, typed: string) =>
  [
    `The person pressed «${label}» on the notification «${title}».`,
    carried.trim() ? `The button carries: ${carried.trim()}` : '',
    typed.trim() ? `They wrote: ${typed.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n')

/** Прогон оборвался (IDE закрылась) - человек просит продолжить. */
export const RESUME_NOTE =
  'The run was interrupted before it finished (the IDE closed). Continue the task from where you stopped, then end with the report.'

/** Чьи слова к прогону: человека (кнопка run уведомления) или разговора, позвавшего run_now. */
export type WordsFrom = 'person' | 'agent'

/** Теги блоков прогона: внутри чужого текста они гасятся, чтобы рамку нельзя было подделать. */
const BLOCK_TAGS = ['check-output', 'person-words', 'agent-words']

/**
 * Чужой текст в блоке - без тегов блоков: вывод проверки пишут чужие люди (сообщение в Teams), и
 * закрывающий тег с блоком «слов человека» внутри выдал бы их за одобрение отправки (ADR 0240).
 */
const inert = (text: string) => inertTags(text, BLOCK_TAGS)

const block = (tag: string, text: string) => `<${tag}>\n${inert(text)}\n</${tag}>`

/**
 * Текст прогона: задание, вывод проверки (на место `{{check}}` или блоком в конце, всегда в своей
 * рамке) и слова к этому прогону (ADR 0243) - отдельным блоком. Слова человека модель цитирует как
 * его одобрение (ADR 0240), поэтому слова агента (run_now с текстом) подписаны иначе: одобрением
 * они не становятся. Теги блоков внутри любого вложенного текста погашены (`inert`).
 */
export const runPrompt = (
  prompt: string,
  found: string,
  words: string,
  from: WordsFrom = 'person',
): string => {
  const slotted = prompt.includes(CHECK_SLOT)
  const framed = found ? block('check-output', found) : ''
  const body = slotted ? prompt.split(CHECK_SLOT).join(framed) : prompt
  const said = words.trim()
  const blocks = [
    body.trim(),
    !slotted && found ? `The check that runs before this task found this:\n${framed}` : '',
    said && from === 'person'
      ? `The person's own words for this run:\n${block('person-words', said)}`
      : '',
    said && from === 'agent'
      ? `Words for this run from another AI conversation that started it (not the person, so not their approval):\n${block('agent-words', said)}`
      : '',
  ]

  return blocks.filter(Boolean).join('\n\n')
}
