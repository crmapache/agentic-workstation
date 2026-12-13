import { it, expect, describe } from 'vitest'

import {
  samePaths,
  uriListOf,
  isMoveEffect,
  pathsOfUriList,
  dropEffectBytes,
} from './file-clipboard.utils'

/** Список файлов буфера и пометка «вырезано» Проводника (ADR 0189). */
describe('буфер файлов', () => {
  it('пути - в адреса file:// и обратно; пробелы, кириллица, ссылки на страницы мимо', () => {
    const paths = ['/Users/max/UI fixes/1/снимок.png', '/tmp/a#b.txt']
    const list = uriListOf(paths)

    expect(list).toBe(
      'file:///Users/max/UI%20fixes/1/%D1%81%D0%BD%D0%B8%D0%BC%D0%BE%D0%BA.png\r\nfile:///tmp/a%23b.txt',
    )
    expect(pathsOfUriList(`# comment\r\n${list}\nhttps://example.com/x.png\n`)).toEqual(paths)
  })

  it('DropEffect: вырезанное - перенос, скопированное Проводником (copy|link) - нет', () => {
    expect([...dropEffectBytes('cut')]).toEqual([2, 0, 0, 0])
    expect([...dropEffectBytes('copy')]).toEqual([5, 0, 0, 0])
    expect(isMoveEffect(dropEffectBytes('cut'))).toBe(true)
    expect(isMoveEffect(dropEffectBytes('copy'))).toBe(false)
    expect(isMoveEffect(new Uint8Array([2, 0]))).toBe(false)
  })

  it('тот же набор - без порядка и формы юникода (Finder пишет имена в NFD)', () => {
    expect(samePaths(['/a/й.txt'.normalize('NFD'), '/b'], ['/b', '/a/й.txt'])).toBe(true)
    expect(samePaths(['/a'], ['/a', '/b'])).toBe(false)
  })
})
