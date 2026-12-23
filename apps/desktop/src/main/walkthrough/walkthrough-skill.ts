import { SKILL_MARK } from '../skills/ide-skill'
import type { IdeSkill } from '../skills/ide-skill'

/**
 * Скилл walkthrough на уровне пользователя (ADR 0142): «/walkthrough что показать» в чате любого
 * проекта начинает звонок с экраном и показ. Кладёт его в папки скиллов skills/ide-skill.ts.
 */

const SKILL_NAME = 'walkthrough'

/**
 * Текст скилла - один на всех провайдеров: папки бывают связаны ссылками (мост человека отдаёт
 * скиллы Claude в `~/.agents/skills`, которые читает и Codex), и каждый может прочесть чужую
 * копию. Claude подставляет просьбу в `$ARGUMENTS`, Codex - нет, поэтому сказано и словами, где
 * она. `allowed-tools` - только у Claude: без вопроса start идёт лишь из скилла.
 */
export const walkthroughSkill = (): string =>
  [
    '---',
    `name: ${SKILL_NAME}`,
    'description: Show the user something on their screen in a voice call - an app, a page, a feature or work just done. Use only when the user runs /walkthrough; the text after it says what to show.',
    'argument-hint: <what to show>',
    'disable-model-invocation: true',
    'allowed-tools: mcp__walkthrough__start',
    '---',
    '',
    SKILL_MARK,
    '',
    '# Walkthrough',
    '',
    'The user asked you to show them something on their screen and by voice. What to show is the text they wrote after /walkthrough: $ARGUMENTS',
    '',
    '1. Call the start tool of the walkthrough server. It starts a voice call with the screen in this chat: from then on everything you write is spoken.',
    '2. If it refuses, tell the user in the chat in one or two sentences what to do (its answer says what) and stop.',
    '3. If the call is on, follow its answer and the walkthrough server rules: one short sentence of what you show, then show it with highlight. If they wrote nothing after /walkthrough, ask with the ask tool what to show.',
    "4. When the showing is done, call finish and wrap up in a sentence or two. The IDE hangs up after 5 seconds of the user's silence; never hang up yourself.",
    '',
    'No walkthrough server in this session - Walkthrough is not available here: it works in Agentic Workstation chats of a project with the Walkthrough, Computer Use and Browser connectors. Say so in the chat.',
    '',
  ].join('\n')

export const WALKTHROUGH_SKILL: IdeSkill = { name: SKILL_NAME, text: walkthroughSkill() }
