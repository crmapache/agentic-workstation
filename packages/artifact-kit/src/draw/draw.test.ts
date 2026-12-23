import { it, expect, describe } from 'vitest'

import { referenceDoc } from '../demo/reference-doc.ts'
import type { ArtifactDoc } from '../schema/document.ts'
import { LANGS } from '../schema/plain.ts'
import type { Block } from '../schema/registry.ts'
import { contentWordCounts } from '../words/content.ts'
import { langOf, interfaceWordCounts } from '../words/interface.ts'
import { scaleOf } from './figure.ts'
import { inline } from './html.ts'
import { drawPage, fitSpans } from './page.ts'

const info = { palette: 'lavender', project: 'proj', day: '2026-12-23' } as const
const draw = (doc: unknown) => drawPage(doc as ArtifactDoc, info, (src) => src)

describe('разметка в строке', () => {
  it('чужая разметка остаётся текстом', () => {
    expect(inline('<img src=x onerror=alert(1)> "q" & b')).toBe(
      '&lt;img src=x onerror=alert(1)&gt; &quot;q&quot; &amp; b',
    )
  })

  it('адрес ссылки - только http, почта и раздел страницы', () => {
    expect(inline('[a](javascript:alert(1))')).not.toContain('<a')
    expect(inline('[a](data:text/html,x)')).not.toContain('<a')
    expect(inline('[a](https://x.com/?q=1&b=2)')).toContain('href="https://x.com/?q=1&amp;b=2"')
    expect(inline('[a](#part-2)')).toBe('<a href="#part-2">a</a>')
  })

  it('кавычка в адресе не выходит из атрибута', () => {
    expect(inline('[a](https://x.com/"onmouseover="alert(1))')).not.toContain('"onmouseover')
  })

  it('внутри кода разметка не работает', () => {
    expect(inline('`**a**` и **б**')).toBe(
      '<code class="is-short">**a**</code> и <strong>б</strong>',
    )
  })

  it('звёздочка умножения - не курсив', () => {
    expect(inline('2 * 3 * 4')).toBe('2 * 3 * 4')
  })
})

describe('страница', () => {
  it('имя в значении блока не становится тегом', () => {
    const evil = '"><script>alert(1)</script>'
    const blocks = [
      { type: 'stats', items: [{ label: evil, value: evil, unit: evil }] },
      {
        type: 'section',
        title: evil,
        blocks: [
          { type: 'bars', title: evil, unit: evil, items: [{ label: evil, value: '1"><script>' }] },
          { type: 'people', items: [{ name: evil, role: evil }] },
          { type: 'code', code: evil, name: evil },
          { type: 'image', src: evil, caption: evil },
          { type: 'swatches', items: [{ name: evil, color: evil }] },
        ],
      },
    ]

    expect(draw({ title: evil, lead: evil, blocks })).not.toContain('<script')
  })

  it('рисуется на каждом языке', () => {
    for (const lang of LANGS) expect(draw({ ...referenceDoc, lang }).length).toBeGreaterThan(50_000)
  })

  it('половина без пары занимает весь ряд', () => {
    const section = (span?: string) =>
      ({ type: 'section', title: 'x', span, blocks: [] }) as unknown as Block

    expect(
      fitSpans([
        section('half'),
        section(),
        section('half'),
        section('half'),
        section('main'),
        section('half'),
      ]),
    ).toEqual(['full', 'full', 'half', 'half', 'full', 'full'])
    expect(fitSpans([section('side'), section('main')])).toEqual(['side', 'main'])
  })
})

describe('шкала', () => {
  it('шаг ровный, край накрывает данные', () => {
    expect(scaleOf(0, 78).ticks).toEqual([0, 20, 40, 60, 80])
    expect(scaleOf(0, 0.9).high).toBeGreaterThanOrEqual(0.9)
    expect(scaleOf(0, 0).ticks).toHaveLength(2)
  })

  it('названные края не двигаются', () => {
    expect(scaleOf(0, 12, undefined, true)).toEqual({
      low: 0,
      high: 12,
      ticks: [0, 2, 4, 6, 8, 10, 12],
    })
  })
})

describe('слова', () => {
  it('у каждого языка полный набор', () => {
    for (const { lang, count, want } of [...contentWordCounts(), ...interfaceWordCounts()]) {
      expect([lang, count]).toEqual([lang, want])
    }
  })

  it('метка браузера узнаётся', () => {
    expect(langOf('pt-BR')).toBe('pt')
    expect(langOf('in')).toBe('id')
    expect(langOf('xx')).toBeNull()
  })
})
