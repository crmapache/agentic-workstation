import { it, expect, describe } from 'vitest'

import { matchesGlob } from './globs'
import { metaFlag, metaList, metaText, markdownOf, sectionsOf } from './harness-markdown'

describe('markdownOf', () => {
  it('reads strict YAML frontmatter and where the body starts', () => {
    const md = markdownOf('---\nname: adr\npaths:\n  - "src/**"\n---\n# Body\n')

    expect(metaText(md.meta, 'name')).toBe('adr')
    expect(metaList(md.meta, 'paths')).toEqual(['src/**'])
    expect(md.body).toBe('# Body\n')
    expect(md.bodyLine).toBe(6)
  })

  it('falls back to a line reader when a description has a colon, as the CLIs do', () => {
    const md = markdownOf(
      '---\nname: save\ndescription: Use when: the review ran\ndisable-model-invocation: true\ntools: Read, Grep\n---\nx',
    )

    expect(metaText(md.meta, 'description')).toBe('Use when: the review ran')
    expect(metaFlag(md.meta, 'disable-model-invocation')).toBe(true)
    expect(metaList(md.meta, 'tools')).toEqual(['Read', 'Grep'])
  })

  it('joins folded block lines in the fallback reader', () => {
    const md = markdownOf('---\nname: a: b\ndescription: >\n  first line\n  second\n---\n')

    expect(metaText(md.meta, 'description')).toBe('first line second')
  })

  it('has no meta without frontmatter', () => {
    expect(markdownOf('# Title').meta).toEqual({})
  })
})

describe('sectionsOf', () => {
  it('cuts by the largest heading level that repeats', () => {
    const body = '# One\nA\n## Sub\nB\n# Two\nC\n'

    expect(sectionsOf(body, 1, 'FILE').map((section) => [section.title, section.line])).toEqual([
      ['One', 1],
      ['Two', 5],
    ])
  })

  it('keeps the preamble under the single top title and cuts by the second level', () => {
    const body = '# Project notes\nIntro\n\n## Commands\nx\n## Rules\ny\n'
    const sections = sectionsOf(body, 3, 'CLAUDE.md')

    expect(sections.map((section) => section.title)).toEqual(['Project notes', 'Commands', 'Rules'])
    expect(sections[1]?.line).toBe(6)
  })

  it('ignores headings inside code fences', () => {
    const body = '# A\n```md\n# not a heading\n```\n# B\n'

    expect(sectionsOf(body, 1, 'F').map((section) => section.title)).toEqual(['A', 'B'])
  })

  it('is one section when nothing repeats', () => {
    expect(sectionsOf('just text', 1, 'F')).toEqual([{ title: 'F', line: 1, text: 'just text' }])
  })
})

describe('matchesGlob', () => {
  it.each([
    ['src/a/b.ts', 'src/**', true],
    ['src/a/b.ts', 'src/**/*.ts', true],
    ['src/b.ts', 'src/**/*.ts', true],
    ['src/b.tsx', 'src/**/*.ts', false],
    ['a.scss', '**/*.scss', true],
    ['x/y.tsx', '**/*.{ts,tsx}', true],
    ['docs/adr/1.md', './docs/adr/**', true],
    ['docs/x.md', 'docs/*.md', true],
    ['docs/a/x.md', 'docs/*.md', false],
    ['file.ts', 'file?ts', true],
    ['file/ts', 'file?ts', false],
  ])('%s against %s is %s', (path, glob, expected) => {
    expect(matchesGlob(path, glob)).toBe(expected)
  })
})
