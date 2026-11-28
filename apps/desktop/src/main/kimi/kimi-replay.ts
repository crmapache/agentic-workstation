import type { AcpPromptReader, AcpBackgroundReport } from '../acp/feed/acp-feed-options'

/**
 * Kimi 2.7 при повторе истории (`session/load`) отдаёт сообщением человека всё, что лежит в его
 * разговоре ролью user, вместе со своими вставками; кто их написал (`origin`), по ACP не уходит.
 * Вживую этих вставок нет вовсе: ACP Kimi шлёт только ход, начатый клиентом. Узнаются они по
 * шаблонам Kimi (agent-core-v2: notificationXml, skill/prompt, goal).
 */

/** Отчёт фоновой задачи (`renderNotificationXml`): им Kimi сам начинает ход. */
const NOTIFICATION = /^<notification\b([^>]*)>\n([\s\S]*?)\n?<\/notification>\s*$/

/** Вложенные блоки отчёта: путь к выводу, кусок вывода, ответ на вопрос. */
const CHILD_BLOCK = /\n<(?:output-file|output-preview|answer)\b[\s\S]*$/

/** Подсказка агенту, как поднять упавшего субагента: Kimi пишет её прямо за строкой итога. */
const AGENT_RECOVERY = /To recover or continue this subagent[\s\S]*$/

/** Хвост строки итога (`buildAgentTaskNotificationBody`): чем кончилась задача и почему. */
const OUTCOME_TAIL =
  /\s+(?:completed|failed|lost|killed|timed out|was stopped by user|was stopped)\.(?:\s+Reason:[\s\S]*)?$/

/**
 * Скилл, который вызвала сама модель: в ленте он уже стоит вызовом Skill. Между строкой и блоком
 * скилла Kimi 2.7 ставит пустую строку.
 */
const MODEL_SKILL =
  /^Skill tool loaded instructions for this request\. Follow them\.\s*<skill-loaded\b/

/** Скилл, который человек позвал командой «/»: Kimi хранит вместо команды весь текст скилла. */
const USER_SKILL =
  /^User activated the skill "[^\n]*"\. Follow the loaded skill instructions\.\s*<skill-loaded\b([^>]*)>/

/** Ход цели (`GOAL_CONTINUATION_PROMPT`): его Kimi начинает сам, пока цель не закрыта. */
const GOAL_TURN = 'Continue working toward the active goal.\nKeep the self-audit brief.'

const XML_ENTITIES: Record<string, string> = { amp: '&', quot: '"', lt: '<', gt: '>' }

/** Атрибуты открывающего тега: имя → значение без экранирования Kimi. */
const attributesOf = (tag: string): Record<string, string> =>
  Object.fromEntries(
    [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name = '', value = '']) => [
      name,
      value.replace(/&(amp|quot|lt|gt);/g, (_match, entity: string) => XML_ENTITIES[entity] ?? ''),
    ]),
  )

/**
 * Отчёт фоновой задачи словами: чем кончилась - из `type` (`task.lost`), что за задача - описание
 * из строки итога без хвоста «lost.» и без строки времени.
 */
const reportOf = (attributes: string, inner: string): AcpBackgroundReport => {
  const { type = '' } = attributesOf(attributes)
  const lines = inner.replace(CHILD_BLOCK, '').split('\n')
  const title = lines.find((line) => line.startsWith('Title: '))?.slice('Title: '.length) ?? ''
  const body = lines
    .filter((line) => !/^(?:Title|Severity|Wall time): /.test(line))
    .join(' ')
    .replace(AGENT_RECOVERY, '')
    .trim()
    .replace(OUTCOME_TAIL, '')
    .replace(/\s+/g, ' ')
    .trim()

  return { status: type.replace(/^task\./, ''), what: body || title }
}

/** Kimi при повторе истории: отчёт задачи - ход агента, скилл модели - ничего, свой скилл - «/». */
export const kimiPrompts: AcpPromptReader = (text) => {
  const notification = NOTIFICATION.exec(text)

  if (notification) {
    return { kind: 'agent', report: reportOf(notification[1] ?? '', notification[2] ?? '') }
  }

  if (MODEL_SKILL.test(text)) return { kind: 'none' }
  if (text.startsWith(GOAL_TURN)) return { kind: 'agent', report: null }

  const skill = USER_SKILL.exec(text)

  if (skill) {
    const { name = '', args = '' } = attributesOf(skill[1] ?? '')

    return { kind: 'person', text: args ? `/${name} ${args}` : `/${name}` }
  }

  return { kind: 'person', text }
}
