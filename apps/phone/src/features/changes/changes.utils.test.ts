import { it, expect, describe } from 'vitest'

import { splitPath } from './changes.utils'

describe('путь файла в списке изменений', () => {
  it('имя и папка отдельно, файл в корне - без папки', () => {
    expect(splitPath('src/app/main.ts')).toEqual({ name: 'main.ts', folder: 'src/app' })
    expect(splitPath('README.md')).toEqual({ name: 'README.md', folder: '' })
  })
})
