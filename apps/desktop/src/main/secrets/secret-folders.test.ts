import { it, expect, describe } from 'vitest'

import { SECRET_LIMITS } from '@shared/secrets'

import {
  folderNamed,
  liveFolders,
  folderNameOf,
  folderViewOf,
  placeOfScope,
  folderOfEntry,
} from './secret-folders'
import type { SecretFolder } from './secret-records'

const folder = (patch: Partial<SecretFolder>): SecretFolder => ({
  id: 'f1',
  place: 'remote:github.com/me/app',
  name: 'Work',
  createdAt: 1,
  deleted: false,
  ...patch,
})

describe('secret folders', () => {
  it('a folder of everywhere lives in Home, of the project - in its place', () => {
    expect(placeOfScope('everywhere', 'remote:x')).toBe('home')
    expect(placeOfScope('project', 'remote:x')).toBe('remote:x')
  })

  it('lists live folders of the given places by name, ignoring case', () => {
    const list = liveFolders(
      [
        folder({ id: 'b', name: 'banks' }),
        folder({ id: 'a', name: 'Apps' }),
        folder({ id: 'gone', name: 'Old', deleted: true }),
        folder({ id: 'other', name: 'Other', place: 'remote:other' }),
        folder({ id: 'home', name: 'Shared', place: 'home' }),
      ],
      ['remote:github.com/me/app', 'home'],
    )

    expect(list.map((one) => one.id)).toEqual(['a', 'b', 'home'])
  })

  it('an entry is in a folder only if the folder is alive and of the same place', () => {
    const folders = new Map([['f1', folder({})]])

    expect(folderOfEntry({ folder: 'f1', place: 'remote:github.com/me/app' }, folders)?.id).toBe(
      'f1',
    )
    // Запись перенесли в общие на другом компьютере, а папка осталась у проекта.
    expect(folderOfEntry({ folder: 'f1', place: 'home' }, folders)).toBeNull()
    expect(folderOfEntry({ folder: 'gone', place: 'remote:github.com/me/app' }, folders)).toBeNull()
    expect(folderOfEntry({ folder: '', place: 'remote:github.com/me/app' }, folders)).toBeNull()
  })

  it('a folder name is trimmed and must be there and not too long', () => {
    expect(folderNameOf('  Banks ')).toEqual({ ok: true, name: 'Banks' })
    expect(folderNameOf('   ')).toEqual({ ok: false, code: 'folderName' })
    expect(folderNameOf('x'.repeat(SECRET_LIMITS.folderName + 1))).toEqual({
      ok: false,
      code: 'folderName',
    })
  })

  it('finds a folder by name in its place only, and not the one being renamed', () => {
    const folders = [folder({}), folder({ id: 'f2', name: 'Work', place: 'home' })]

    expect(folderNamed(folders, 'remote:github.com/me/app', ' work ')?.id).toBe('f1')
    expect(folderNamed(folders, 'home', 'WORK')?.id).toBe('f2')
    expect(folderNamed(folders, 'remote:github.com/me/app', 'Work', 'f1')).toBeNull()
    expect(folderNamed(folders, 'remote:other', 'Work')).toBeNull()
  })

  it('shows a Home folder as everywhere', () => {
    expect(folderViewOf(folder({ place: 'home' }))).toEqual({
      id: 'f1',
      scope: 'everywhere',
      name: 'Work',
    })
  })
})
