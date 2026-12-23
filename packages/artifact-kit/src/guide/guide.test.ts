import { it, expect, describe } from 'vitest'

import { guideFor, skillText, listedBlocks, blocksReference } from './guide.ts'

describe('справка агенту', () => {
  it('называет каждый блок', () => {
    const skill = skillText()
    const reference = blocksReference()

    for (const name of listedBlocks()) {
      expect(skill).toMatch(new RegExp(`\\b${name}\\b`))
      expect(reference).toContain(`### ${name}\n`)
    }
  })

  it('поля описаны типами, а не «unknown»', () => {
    expect(blocksReference()).not.toMatch(/: (unknown|lazy|any)\b/)
  })

  it('инструмент отвечает и правилами, и нужными блоками', () => {
    expect(guideFor([])).not.toContain('name: artifact')
    expect(guideFor([])).toContain('Call `artifact_guide` with the names')
    expect(guideFor(['stats', 'graph'])).toContain('### stats')
    expect(guideFor(['stats', 'graph'])).toContain('No such blocks: graph')
  })
})
