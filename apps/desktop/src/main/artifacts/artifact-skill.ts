import { canvasSkillText } from '@agentic-workstation/artifact-kit/guide/canvas-guide'
import { skillText, blocksReference } from '@agentic-workstation/artifact-kit/guide/guide'

import { SKILL_MARK } from '../skills/ide-skill'
import type { IdeSkill } from '../skills/ide-skill'

const marked = (text: string) => text.replace(/^(---\n[\s\S]*?\n---\n)/, `$1\n${SKILL_MARK}\n`)

/**
 * Скилл artifact (ADR 0278): «сделай артефакт» в чате любого проекта. Текст и перечень блоков
 * собирает кит из своей схемы, метка IDE встаёт под шапкой.
 */
export const artifactSkill = (): IdeSkill => ({
  name: 'artifact',
  text: marked(skillText()),
  files: { 'blocks.md': `${SKILL_MARK}\n\n${blocksReference()}` },
})

/** Скилл canvas (ADR 0315): «покажи, как будет выглядеть» - прототип холстом, а не сервером на localhost. */
export const canvasSkill = (): IdeSkill => ({ name: 'canvas', text: marked(canvasSkillText()) })
