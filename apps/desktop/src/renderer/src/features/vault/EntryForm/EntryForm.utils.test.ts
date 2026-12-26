import { it, expect, describe } from 'vitest'

import { generatePassword, DEFAULT_PASSWORD_RECIPE } from '@shared/secret-password'
import type { SecretEntryView } from '@shared/secrets'

import { REMOVED } from './EntryForm.constants'
import type { EntryFormState } from './EntryForm.types'
import {
  formOf,
  draftOf,
  formParts,
  siteLines,
  isSendable,
  secretValue,
  formProblems,
  formIconOwner,
  randomBelowFrom,
  cryptoRandomBelow,
} from './EntryForm.utils'

const saved: SecretEntryView = {
  id: 'e1',
  scope: 'project',
  folder: 'f1',
  kind: 'login',
  icon: null,
  title: 'GitHub',
  urls: ['github.com'],
  username: 'octo',
  hasPassword: true,
  hasTotp: true,
  hasNote: false,
  fields: [
    { id: 'f-open', name: 'Account', hidden: false, value: '42' },
    { id: 'f-hidden', name: 'PIN', hidden: true, value: '' },
  ],
  vars: [],
  access: 'ask',
  favorite: false,
  createdAt: 0,
  updatedAt: 0,
  usedAt: 0,
}

const fresh = (patch: Partial<EntryFormState> = {}): EntryFormState => ({
  ...formOf(null, false),
  title: 'New',
  ...patch,
})

describe('форма записи', () => {
  it('новая - логин этого проекта с доступом по умолчанию; в Home - общая', () => {
    const state = formOf(null, false)

    expect(state).toMatchObject({ id: null, kind: 'login', scope: 'project', access: 'allow' })
    expect(formOf(null, true).scope).toBe('everywhere')
  })

  it('новая из папки встаёт в её раздел и папку, правка - в свою папку', () => {
    expect(formOf(null, false, { scope: 'everywhere', folder: 'f9' })).toMatchObject({
      scope: 'everywhere',
      folder: 'f9',
    })
    expect(formOf(null, false).folder).toBeNull()
    expect(formOf(saved, false, { scope: 'everywhere', folder: 'f9' })).toMatchObject({
      scope: 'project',
      folder: 'f1',
    })
  })

  it('правка знает открытые значения и не знает секретов', () => {
    const state = formOf(saved, false)

    expect(state.sites).toBe('github.com')
    expect(state.saved).toEqual({ password: true, totp: true, note: false })
    expect(state.password.text).toBe('')
    expect(state.fields).toEqual([
      { id: 'f-open', name: 'Account', hidden: false, text: '42', filled: false },
      { id: 'f-hidden', name: 'PIN', hidden: true, text: '', filled: true },
    ])
  })
})

describe('черновик для главного процесса', () => {
  it('нетронутый секрет - undefined, набранный - строка, стёртый - пустая строка', () => {
    expect(secretValue({ text: '', removed: false })).toBeUndefined()
    expect(secretValue({ text: 'hunter2', removed: false })).toBe('hunter2')
    expect(secretValue(REMOVED)).toBe('')
  })

  it('правка без изменений оставляет все сохранённые секреты как есть', () => {
    const draft = draftOf(formOf(saved, false))

    expect(draft.password).toBeUndefined()
    expect(draft.totp).toBeUndefined()
    expect(draft.note).toBeUndefined()
    expect(draft.fields).toEqual([
      { id: 'f-open', name: 'Account', hidden: false, value: '42' },
      { id: 'f-hidden', name: 'PIN', hidden: true, value: undefined },
    ])
    expect(draft).toMatchObject({
      id: 'e1',
      folder: 'f1',
      urls: ['github.com'],
      username: 'octo',
      access: 'ask',
    })
  })

  it('стёртый пароль уходит пустой строкой, новый - строкой', () => {
    const state = formOf(saved, false)

    expect(draftOf({ ...state, password: REMOVED }).password).toBe('')
    expect(draftOf({ ...state, totp: { text: 'JBSWY3DP', removed: false } }).totp).toBe('JBSWY3DP')
  })

  it('пустые строки полей и переменных не уходят, имена и сайты обрезаются', () => {
    const state = fresh({
      sites: ' github.com \n\n  gist.github.com',
      fields: [
        { id: 'a', name: ' Code ', hidden: false, text: '7', filled: false },
        { id: 'b', name: '', hidden: true, text: '', filled: false },
      ],
    })
    const draft = draftOf(state)

    expect(draft.urls).toEqual(['github.com', 'gist.github.com'])
    expect(draft.fields).toEqual([{ id: 'a', name: 'Code', hidden: false, value: '7' }])
  })

  it('у новой записи уходит только то, что есть у её вида', () => {
    const typed = fresh({
      sites: 'github.com',
      username: 'octo',
      password: { text: 'secret', removed: false },
      vars: [{ id: 'v', name: 'TOKEN', text: 'x', filled: false }],
    })

    expect(draftOf({ ...typed, kind: 'note' })).toMatchObject({
      urls: [],
      username: '',
      password: undefined,
      vars: [],
    })
    expect(draftOf({ ...typed, kind: 'env' }).vars).toEqual([
      { id: 'v', name: 'TOKEN', value: 'x' },
    ])
    expect(draftOf(typed).vars).toEqual([])
  })

  it('сохранённая переменная без набора остаётся, пустая новая уходит пустой', () => {
    const state = fresh({
      kind: 'env',
      vars: [
        { id: 'old', name: 'OLD', text: '', filled: true },
        { id: 'new', name: 'NEW', text: '', filled: false },
      ],
    })

    expect(draftOf(state).vars).toEqual([
      { id: 'old', name: 'OLD', value: undefined },
      { id: 'new', name: 'NEW', value: '' },
    ])
  })
})

describe('значок формы', () => {
  it('черновик несёт выбор, а подбор идёт за набранным видом', () => {
    expect(draftOf(fresh({ icon: 'figma' })).icon).toBe('figma')
    expect(draftOf(formOf(saved, false)).icon).toBeNull()

    const typed = fresh({ title: 'Work', sites: 'github.com\n\ngist.github.com' })

    expect(formIconOwner(typed).urls).toEqual(['github.com', 'gist.github.com'])
    expect(formIconOwner({ ...typed, kind: 'note' }).urls).toEqual([])
  })
})

describe('части и беды формы', () => {
  it('у правки видно всё, что в записи уже есть, даже не своего вида', () => {
    const keys = formOf(
      { ...saved, kind: 'env', fields: [{ id: 'f', name: 'x', hidden: false, value: '' }] },
      false,
    )

    expect(formParts(keys)).toEqual({ login: true, fields: true, vars: true })
    expect(formParts(fresh({ kind: 'env' }))).toEqual({ login: false, fields: false, vars: true })
  })

  it('пустое имя, не адрес и плохое имя переменной не дают отправить', () => {
    const problems = formProblems(
      fresh({
        title: ' ',
        sites: 'github.com\nnot a site',
        fields: [{ id: 'f', name: '', hidden: false, text: 'value', filled: false }],
      }),
    )

    expect(problems).toEqual({
      title: true,
      badSites: ['not a site'],
      fields: { f: 'nameRequired' },
      vars: {},
    })
    expect(isSendable(problems)).toBe(false)

    const vars = formProblems(
      fresh({
        kind: 'env',
        vars: [
          { id: 'a', name: '1BAD', text: 'x', filled: false },
          { id: 'b', name: '', text: 'x', filled: false },
          { id: 'c', name: 'GOOD_1', text: 'x', filled: false },
          { id: 'd', name: '', text: '', filled: false },
        ],
      }),
    ).vars

    expect(vars).toEqual({ a: 'envName', b: 'nameRequired' })
    expect(isSendable(formProblems(fresh()))).toBe(true)
  })

  it('строки сайтов - по одной, без пустых', () => {
    expect(siteLines('a.com\n\n  b.com  \n')).toEqual(['a.com', 'b.com'])
  })
})

describe('случайность генератора', () => {
  it('отбрасывает числа неполного последнего круга', () => {
    // 2^32 % 3 = 1: число 2^32 - 1 - из неполного круга, его надо пропустить.
    const queue = [2 ** 32 - 1, 7]
    const random = randomBelowFrom((values) => {
      values[0] = queue.shift() ?? 0
    })

    expect(random(3)).toBe(7 % 3)
    expect(queue).toEqual([])
  })

  it('ниже двух - всегда ноль, источник не трогается', () => {
    const random = randomBelowFrom(() => {
      throw new Error('не должен звать источник')
    })

    expect(random(1)).toBe(0)
  })

  it('криптографический источник даёт числа в пределах и пароль по рецепту', () => {
    for (let index = 0; index < 200; index += 1) {
      const value = cryptoRandomBelow(10)

      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(10)
    }

    expect(generatePassword(DEFAULT_PASSWORD_RECIPE, cryptoRandomBelow)).toHaveLength(
      DEFAULT_PASSWORD_RECIPE.length,
    )
  })
})
