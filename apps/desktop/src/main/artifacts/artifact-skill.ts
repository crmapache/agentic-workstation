import { skillText, blocksReference } from '@agentic-workstation/artifact-kit/guide/guide'

import { SKILL_MARK } from '../skills/ide-skill'
import type { IdeSkill } from '../skills/ide-skill'

/**
 * Скилл artifact (ADR 0278): «сделай артефакт» в чате любого проекта. Текст и перечень блоков
 * собирает кит из своей схемы, метка IDE встаёт под шапкой.
 */
export const artifactSkill = (): IdeSkill => ({
  name: 'artifact',
  text: skillText().replace(/^(---\n[\s\S]*?\n---\n)/, `$1\n${SKILL_MARK}\n`),
  files: { 'blocks.md': `${SKILL_MARK}\n\n${blocksReference()}` },
})
