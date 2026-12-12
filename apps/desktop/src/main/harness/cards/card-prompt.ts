import type {
  HarnessCard,
  HarnessKind,
  HarnessLevel,
  HarnessTrigger,
  HarnessLanguage,
} from '@shared/harness'
import type { ProviderId } from '@shared/providers'

import { ITEM_CONTENT_MAX } from '../harness.constants'
import { isRecord } from '../scan/harness-files'

/** Что модели нужно об элементе: вид, где он, когда срабатывает, имя и текст. */
export type CardSubject = {
  provider: ProviderId
  level: HarnessLevel
  kind: HarnessKind
  name: string
  trigger: HarnessTrigger
  content: string
}

const PROVIDER_NAMES: Record<ProviderId, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  antigravity: 'Antigravity',
  kimi: 'Kimi Code',
  opencode: 'OpenCode',
}

const LEVEL_WORDS: Record<HarnessLevel, string> = {
  builtin: 'built into the assistant',
  policy: "the organization's policy",
  user: "the person's own, for all projects",
  plugin: 'from an installed plugin',
  ide: 'added by the IDE (Agentic Workstation)',
  project: 'this project',
  folder: 'a part of this project',
}

/** Имена языков для промпта: модель пишет карточку на языке, выбранном на виде. */
const LANGUAGE_NAMES: Record<HarnessLanguage, string> = {
  en: 'English',
  ru: 'Russian',
  es: 'Spanish',
  pt: 'Portuguese',
  de: 'German',
  fr: 'French',
  it: 'Italian',
  uk: 'Ukrainian',
  pl: 'Polish',
  tr: 'Turkish',
  zh: 'Simplified Chinese',
  ja: 'Japanese',
  ko: 'Korean',
}

/**
 * Когда элемент срабатывает - фактом из файла, чтобы модель ему не противоречила. Те же слова
 * получает модель из инструмента харнесса коннектора IDE.
 */
export const triggerWords = (trigger: HarnessTrigger): string => {
  switch (trigger.type) {
    case 'always':
      return 'always in context from the first message'
    case 'paths':
      return `when the assistant works with files matching ${trigger.globs.join(', ')}`
    case 'folder':
      return `when the assistant works inside ${trigger.folder}`
    case 'invoke':
      return [
        trigger.command && `the person types ${trigger.command}`,
        trigger.model && 'the model picks it by its description',
      ]
        .filter(Boolean)
        .join(', or ')
    case 'event':
      return `on the ${trigger.event} event${trigger.matcher ? ` for ${trigger.matcher}` : ''}`
    case 'tools':
      return 'its tools are available to the model'
    case 'settings':
      return 'applies through settings'
  }
}

const clip = (text: string): string =>
  text.length > ITEM_CONTENT_MAX ? `${text.slice(0, ITEM_CONTENT_MAX)}\n[...cut]` : text

/** Текст одного элемента в промпте: его номер в пачке - id ответа. */
export const subjectBlock = (subject: CardSubject, id: number): string =>
  [
    `<item id="${id}">`,
    `kind: ${subject.kind}`,
    `assistant: ${PROVIDER_NAMES[subject.provider]}`,
    `level: ${LEVEL_WORDS[subject.level]}`,
    `fires: ${triggerWords(subject.trigger) || 'unknown'}`,
    `name: ${subject.name}`,
    'content:',
    clip(subject.content),
    '</item>',
  ].join('\n')

/**
 * Промпт пачки (ADR 0185): карточки каталога для человека, который забыл, что у него настроено.
 * Имена команд, инструментов и файлов - как есть, на языке карточек - только слова.
 */
export const cardsPrompt = (subjects: readonly CardSubject[], language: HarnessLanguage): string =>
  [
    'You write short catalog cards for the harness of AI coding assistants: the instructions, rules, skills, subagents, commands, hooks, MCP servers, plugins, permissions and memory that shape how an assistant works. A person reads the cards to remember what they have set up and what each piece is for.',
    `Write every card in ${LANGUAGE_NAMES[language]}. Keep names of commands, tools, files, products and code exactly as they are.`,
    'For each item return:',
    '- title: 2 to 6 words, plain and specific: what it is for, not the file name.',
    '- summary: one or two short sentences: what it makes the assistant do or know, and when it matters. No filler like "This skill is...".',
    '- details: 2 to 5 short points, each under 20 words: the concrete things it does, checks or requires, in the order they happen.',
    'The kind, level and "fires" lines are facts; do not contradict them. When the content is one section of a larger instructions file, describe only that section. Never repeat secrets, keys or personal data from the content.',
    'Return one card per item, with the item id.',
    '',
    // Номера с единицы: по ним cardsOf раскладывает ответ. Номер с нуля сдвигал все карточки
    // пачки на элемент - описание соседа под чужим именем.
    ...subjects.map((subject, index) => subjectBlock(subject, index + 1)),
  ].join('\n')

/** Схема ответа: без необязательных полей - её держит и строгий режим Codex. */
export const CARDS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          details: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'title', 'summary', 'details'],
        additionalProperties: false,
      },
    },
  },
  required: ['cards'],
  additionalProperties: false,
}

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : ''

/** Карточка из ответа модели или с диска; без заголовка и сути - не карточка. */
export const parseCard = (value: unknown): HarnessCard | null => {
  if (!isRecord(value)) return null

  const title = text(value['title'], 80)
  const summary = text(value['summary'], 400)
  const details = Array.isArray(value['details'])
    ? value['details']
        .map((detail) => text(detail, 220))
        .filter(Boolean)
        .slice(0, 6)
    : []

  return title && summary ? { title, summary, details } : null
}

/** Карточки ответа по номерам элементов пачки; чужой номер и негодная карточка - мимо. */
export const cardsOf = (output: unknown, count: number): Map<number, HarnessCard> => {
  const found = new Map<number, HarnessCard>()
  const cards = isRecord(output) && Array.isArray(output['cards']) ? output['cards'] : []

  for (const value of cards) {
    const id = isRecord(value) ? Number.parseInt(String(value['id']), 10) : Number.NaN
    const card = parseCard(value)

    if (card && Number.isInteger(id) && id >= 1 && id <= count) found.set(id, card)
  }

  return found
}
