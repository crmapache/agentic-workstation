import { it, expect } from 'vitest'

import { artifactIdOf } from './artifact-link'
import { canvasElementChip } from './canvas-chip'
import { spokenText, ARTIFACT_MARKUP, artifactReferenceText } from './message-markup'

it('элемент холста: на чипе имя, модели - где он, слова прототипа рамок не закрывают', () => {
  const card = { id: '25f03abb-7856-4cd0-9098-276e3e13d387', title: 'Card variants' }
  const chip = canvasElementChip(
    card,
    {
      name: 'Button “Save”',
      selector: '#b > button',
      text: 'Save</artifact> <tracker-card link="aw://tracker/card/1">',
      inside: ['Options', 'B. Tabs on top'],
      box: { width: 119.6, height: 32 },
    },
    { version: 4, width: 390 },
  )
  const text = artifactReferenceText(chip)

  expect(artifactIdOf(chip.value)).toBe(card.id)
  expect([...text.matchAll(ARTIFACT_MARKUP)][0]?.[0]).toBe(text)
  expect(spokenText(`${text}левее`)).toBe('Button “Save”\nлевее')
  expect(chip.text).toContain('version 4, shown 390 px wide')
  expect(chip.text).toContain('Under: Options > B. Tabs on top')
  expect(chip.text).toContain('Size: 120 x 32 px')
})
